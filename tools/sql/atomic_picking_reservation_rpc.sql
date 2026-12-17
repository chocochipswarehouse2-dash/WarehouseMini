-- ============================================================================
-- WMS Inventory — Level 2 Atomic Picking Reservation RPC (PostgreSQL)
-- Prevents TOCTOU double-claim race conditions across concurrent channels:
--   Online / Marketplace, Manual / Retur, Peminjaman, & Surat Jalan Store.
-- Uses pg_advisory_xact_lock sorted by SKU (deadlock-free, ~1-3 KB single RPC).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reserve_and_create_picking_batch(
  p_no_sj text,
  p_tujuan text DEFAULT 'Marketplace',
  p_tanggal text DEFAULT NULL,
  p_invoice_picking text DEFAULT NULL,
  p_ttl_hours integer DEFAULT 24,
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_no_sj text := UPPER(TRIM(COALESCE(p_no_sj, '')));
  v_tujuan text := COALESCE(NULLIF(TRIM(p_tujuan), ''), 'Marketplace');
  v_tanggal text := COALESCE(NULLIF(TRIM(p_tanggal), ''), TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD'));
  v_ttl_hours integer := GREATEST(1, LEAST(168, COALESCE(p_ttl_hours, 24)));
  v_cutoff_ts timestamptz := NOW() - make_interval(hours => GREATEST(1, LEAST(168, COALESCE(p_ttl_hours, 24))));
  v_now_ts timestamptz := NOW();
  v_base_id bigint := (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::bigint * 1000;

  v_existing_invoice text;
  v_final_invoice text;
  v_has_progress boolean := false;
  v_preserved_rows jsonb;

  v_sku text;
  v_idx integer := 0;
  v_item jsonb;
  v_qty_req integer;
  v_nama_produk text;
  v_chosen_lokasi text;
  v_fallback_lokasi text;
  v_cand_elem text;
  v_phys_qty integer;
  v_res_qty integer;
  v_free_qty integer;
  v_new_id bigint;
  v_created_rows jsonb := '[]'::jsonb;
  v_collisions jsonb := '[]'::jsonb;
BEGIN
  IF v_no_sj = '' THEN
    RAISE EXCEPTION 'p_no_sj tidak boleh kosong';
  END IF;

  -- 1. Deadlock-free advisory lock per SJ + sorted SKUs
  PERFORM pg_advisory_xact_lock(hashtext('wms_pick_sj_' || v_no_sj));

  FOR v_sku IN
    SELECT DISTINCT UPPER(TRIM(COALESCE(elem->>'sku', ''))) AS s
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) AS elem
    WHERE TRIM(COALESCE(elem->>'sku', '')) <> ''
    ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(hashtext('wms_pick_sku_' || v_sku));
  END LOOP;

  -- 2. Guardrail: preserve existing progress or already issued invoice_picking
  SELECT
    MAX(NULLIF(UPPER(TRIM(invoice_picking)), '')),
    BOOL_OR(
      COALESCE(qty_picked, 0) > 0
      OR UPPER(COALESCE(status, '')) IN ('SEDANG PICKING', 'SELESAI')
    )
  INTO v_existing_invoice, v_has_progress
  FROM public.picking_list
  WHERE UPPER(TRIM(no_sj)) = v_no_sj;

  IF COALESCE(v_has_progress, false) THEN
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_preserved_rows
    FROM (
      SELECT id, invoice_picking, no_sj, tanggal, tujuan, sku, nama_produk, qty_req, qty_picked, lokasi, status, picker_name, created_at
      FROM public.picking_list
      WHERE UPPER(TRIM(no_sj)) = v_no_sj
      ORDER BY id ASC
    ) t;

    RETURN jsonb_build_object(
      'status', 'preserved',
      'invoice_picking', COALESCE(v_existing_invoice, p_invoice_picking, ''),
      'items', v_preserved_rows,
      'collisions', '[]'::jsonb
    );
  END IF;

  v_final_invoice := COALESCE(
    NULLIF(UPPER(TRIM(v_existing_invoice)), ''),
    NULLIF(UPPER(TRIM(p_invoice_picking)), ''),
    'WA' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || 'RPC' || UPPER(SUBSTRING(MD5(RANDOM()::text), 1, 4))
  );

  -- 3. Remove stale PENDING rows for this SJ before re-allocating
  DELETE FROM public.picking_list
  WHERE UPPER(TRIM(no_sj)) = v_no_sj
    AND UPPER(COALESCE(status, 'PENDING')) NOT IN ('SEDANG PICKING', 'SELESAI');

  -- 4. Allocate each requested item atomically using live physical minus active TTL-bounded reservations
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb))
  LOOP
    v_idx := v_idx + 1;
    v_sku := UPPER(TRIM(COALESCE(v_item->>'sku', '')));
    IF v_sku = '' THEN
      CONTINUE;
    END IF;

    v_qty_req := GREATEST(1, COALESCE(NULLIF(TRIM(v_item->>'qty_req'), '')::integer, 1));
    v_nama_produk := COALESCE(NULLIF(TRIM(v_item->>'nama_produk'), ''), v_sku);
    v_fallback_lokasi := UPPER(TRIM(COALESCE(v_item->>'lokasi', '-')));
    IF v_fallback_lokasi = '' THEN
      v_fallback_lokasi := '-';
    END IF;

    v_chosen_lokasi := NULL;

    -- Try candidate_locations in caller-supplied Multi-Building priority order
    IF jsonb_typeof(v_item->'candidate_locations') = 'array' AND jsonb_array_length(v_item->'candidate_locations') > 0 THEN
      FOR v_cand_elem IN
        SELECT UPPER(TRIM(elem))
        FROM jsonb_array_elements_text(v_item->'candidate_locations') AS elem
        WHERE TRIM(elem) <> ''
      LOOP
        IF v_cand_elem IN ('ONLINE', 'OFFLINE', '-', 'KOSONG') THEN
          CONTINUE;
        END IF;

        SELECT COALESCE(SUM(GREATEST(0, COALESCE(sisa_stok, 0))), 0)::integer
        INTO v_phys_qty
        FROM public.stok_real_fisik
        WHERE UPPER(TRIM(sku)) = v_sku
          AND UPPER(TRIM(lokasi)) = v_cand_elem;

        SELECT COALESCE(SUM(GREATEST(0, COALESCE(qty_req, 0) - COALESCE(qty_picked, 0))), 0)::integer
        INTO v_res_qty
        FROM public.picking_list
        WHERE UPPER(TRIM(sku)) = v_sku
          AND UPPER(TRIM(lokasi)) = v_cand_elem
          AND UPPER(COALESCE(status, 'PENDING')) NOT IN ('SELESAI', 'KOSONG', 'BATAL')
          AND created_at >= v_cutoff_ts;

        v_free_qty := COALESCE(v_phys_qty, 0) - COALESCE(v_res_qty, 0);
        IF v_free_qty > 0 THEN
          v_chosen_lokasi := v_cand_elem;
          EXIT;
        END IF;
      END LOOP;
    END IF;

    -- Check fallback location if no candidate matched yet (or if caller passed explicit single store/non-rack)
    IF v_chosen_lokasi IS NULL THEN
      IF v_fallback_lokasi NOT IN ('ONLINE', 'OFFLINE', '-', 'KOSONG') THEN
        SELECT COALESCE(SUM(GREATEST(0, COALESCE(sisa_stok, 0))), 0)::integer
        INTO v_phys_qty
        FROM public.stok_real_fisik
        WHERE UPPER(TRIM(sku)) = v_sku
          AND UPPER(TRIM(lokasi)) = v_fallback_lokasi;

        SELECT COALESCE(SUM(GREATEST(0, COALESCE(qty_req, 0) - COALESCE(qty_picked, 0))), 0)::integer
        INTO v_res_qty
        FROM public.picking_list
        WHERE UPPER(TRIM(sku)) = v_sku
          AND UPPER(TRIM(lokasi)) = v_fallback_lokasi
          AND UPPER(COALESCE(status, 'PENDING')) NOT IN ('SELESAI', 'KOSONG', 'BATAL')
          AND created_at >= v_cutoff_ts;

        IF (COALESCE(v_phys_qty, 0) - COALESCE(v_res_qty, 0)) > 0 THEN
          v_chosen_lokasi := v_fallback_lokasi;
        ELSIF COALESCE(v_phys_qty, 0) = 0 AND v_tujuan ~* 'store|toko|outlet' THEN
          v_chosen_lokasi := v_fallback_lokasi;
        ELSE
          v_collisions := v_collisions || jsonb_build_array(
            jsonb_build_object(
              'sku', v_sku,
              'requested_lokasi', v_fallback_lokasi,
              'resolved_lokasi', '-',
              'reason', 'TERPAKAI_ANTREAN_LAIN'
            )
          );
          v_chosen_lokasi := '-';
        END IF;
      ELSE
        v_chosen_lokasi := v_fallback_lokasi;
      END IF;
    ELSIF v_fallback_lokasi <> '-' AND v_chosen_lokasi <> v_fallback_lokasi THEN
      v_collisions := v_collisions || jsonb_build_array(
        jsonb_build_object(
          'sku', v_sku,
          'requested_lokasi', v_fallback_lokasi,
          'resolved_lokasi', v_chosen_lokasi,
          'reason', 'AUTO_REROUTED_COLLISION'
        )
      );
    END IF;

    v_new_id := v_base_id + v_idx;

    INSERT INTO public.picking_list (
      id,
      invoice_picking,
      no_sj,
      tanggal,
      tujuan,
      sku,
      nama_produk,
      qty_req,
      qty_picked,
      lokasi,
      status,
      created_at
    ) VALUES (
      v_new_id,
      v_final_invoice,
      v_no_sj,
      v_tanggal,
      v_tujuan,
      v_sku,
      v_nama_produk,
      v_qty_req,
      0,
      v_chosen_lokasi,
      'PENDING',
      v_now_ts
    );

    v_created_rows := v_created_rows || jsonb_build_array(
      jsonb_build_object(
        'id', v_new_id,
        'invoice_picking', v_final_invoice,
        'no_sj', v_no_sj,
        'tanggal', v_tanggal,
        'tujuan', v_tujuan,
        'sku', v_sku,
        'nama_produk', v_nama_produk,
        'qty_req', v_qty_req,
        'qty_picked', 0,
        'lokasi', v_chosen_lokasi,
        'status', 'PENDING',
        'created_at', v_now_ts
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'status', 'created',
    'invoice_picking', v_final_invoice,
    'items', v_created_rows,
    'collisions', v_collisions
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.reserve_and_create_picking_batch(text, text, text, text, integer, jsonb)
  TO anon, authenticated;
