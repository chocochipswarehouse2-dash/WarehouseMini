import React from 'react';
import { UserSession, ProductItem } from '../../types';
import { OnlineMarketplaceTab } from './OnlineFulfilment/OnlineMarketplaceTab';

interface WebsiteTabProps {
  session?: UserSession | null;
  productCatalog?: ProductItem[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
  isTabActive?: boolean;
}

export const WebsiteTab: React.FC<WebsiteTabProps> = ({
  session,
  productCatalog = [],
  onShowToast,
  isTabActive = true,
}) => (
  <OnlineMarketplaceTab
    marketplace="website"
    session={session}
    productCatalog={productCatalog}
    onShowToast={onShowToast}
    isTabActive={isTabActive}
  />
);
