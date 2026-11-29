import React from 'react';
import { UserSession, ProductItem } from '../../types';
import { OnlineMarketplaceTab } from './OnlineFulfilment/OnlineMarketplaceTab';

interface WebsiteTabProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export const WebsiteTab: React.FC<WebsiteTabProps> = ({
  session,
  productCatalog = [],
  onShowToast,
}) => (
  <OnlineMarketplaceTab
    marketplace="website"
    session={session}
    productCatalog={productCatalog}
    onShowToast={onShowToast}
  />
);
