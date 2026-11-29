import React from 'react';
import { UserSession, ProductItem } from '../../types';
import { OnlineMarketplaceTab } from './OnlineFulfilment/OnlineMarketplaceTab';

interface WooCommerceTabProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const WooCommerceTab: React.FC<WooCommerceTabProps> = ({
  session,
  productCatalog = [],
  onShowToast,
}) => (
  <OnlineMarketplaceTab
    marketplace="woocommerce"
    session={session}
    productCatalog={productCatalog}
    onShowToast={onShowToast}
  />
);
