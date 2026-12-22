import React from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AuthProvider } from './context/AuthContext';
import { AuthGate } from './components/AuthGate';
import { SubscriptionLockModal } from './components/SubscriptionLockModal';
import { ExecutiveGatewayDashboard } from './screens/ExecutiveGatewayDashboard';
import { DocumentChainWorkspace } from './screens/DocumentChainWorkspace';
import { QuotationCreationShare } from './screens/QuotationCreationShare';
import { DeliveryNoteDispatch } from './screens/DeliveryNoteDispatch';
import { CompanyLauncherStartup } from './screens/CompanyLauncherStartup';
import { ApplicationsLauncher } from './screens/ApplicationsLauncher';
import { CompanyFeatureConfiguration } from './screens/CompanyFeatureConfiguration';
import { CreditDebitNoteReturns } from './screens/CreditDebitNoteReturns';
import { UniversalVoucherEntry } from './screens/UniversalVoucherEntry';
import { PurchaseBillExpenses } from './screens/PurchaseBillExpenses';
import { ReceiptVoucherCollection } from './screens/ReceiptVoucherCollection';
import { BankReconciliationStatement } from './screens/BankReconciliationStatement';
import { DayBookVoucherRegister } from './screens/DayBookVoucherRegister';
import { CustomersSuppliersDirectory } from './screens/CustomersSuppliersDirectory';
import { ProjectCostingProfitability } from './screens/ProjectCostingProfitability';
import { ChartOfAccountsTree } from './screens/ChartOfAccountsTree';
import { ItemsStockGodowns } from './screens/ItemsStockGodowns';
import { LedgerStatementOutstanding } from './screens/LedgerStatementOutstanding';
import { CreateEditItemService } from './screens/CreateEditItemService';
import { VatFilingFinancialReports } from './screens/VatFilingFinancialReports';
import { FinancialReportsHub } from './screens/FinancialReportsHub';
import { UsersRolesAuditLog } from './screens/UsersRolesAuditLog';
import { DataBackupCloudSyncCenter } from './screens/DataBackupCloudSyncCenter';
import { VoucherRegistersHub } from './screens/VoucherRegistersHub';

export const App: React.FC = () => {
  const Router =
    typeof window !== 'undefined' && window.location.protocol === 'file:'
      ? HashRouter
      : BrowserRouter;

  return (
    <AuthProvider>
      <AuthGate>
        <AppProvider>
          <Router>
            <SubscriptionLockModal />
            <Routes>
          <Route path="/" element={<ExecutiveGatewayDashboard />} />
          <Route path="/document-chain" element={<DocumentChainWorkspace />} />
          <Route path="/quotations" element={<QuotationCreationShare />} />
          <Route path="/delivery-notes" element={<DeliveryNoteDispatch />} />
          <Route path="/company-launcher" element={<CompanyLauncherStartup />} />
          <Route path="/apps" element={<ApplicationsLauncher />} />
          <Route path="/company-features" element={<CompanyFeatureConfiguration />} />
          <Route path="/credit-debit-note" element={<CreditDebitNoteReturns />} />
          <Route path="/voucher-entry" element={<UniversalVoucherEntry />} />
          <Route path="/purchase-bill" element={<PurchaseBillExpenses />} />
          <Route path="/receipt-voucher" element={<ReceiptVoucherCollection />} />
          <Route path="/bank-reconciliation" element={<BankReconciliationStatement />} />
          <Route path="/day-book" element={<DayBookVoucherRegister />} />
          <Route path="/masters-directory" element={<CustomersSuppliersDirectory />} />
          <Route path="/project-costing" element={<ProjectCostingProfitability />} />
          <Route path="/chart-of-accounts" element={<ChartOfAccountsTree />} />
          <Route path="/items-stock" element={<ItemsStockGodowns />} />
          <Route path="/ledger-statement" element={<LedgerStatementOutstanding />} />
          <Route path="/item-master" element={<CreateEditItemService />} />
          <Route path="/vat-reports" element={<VatFilingFinancialReports />} />
          <Route path="/financial-reports" element={<FinancialReportsHub />} />
          <Route path="/users-audit" element={<UsersRolesAuditLog />} />
          <Route path="/backup-sync" element={<DataBackupCloudSyncCenter />} />
          <Route path="/voucher-registers" element={<VoucherRegistersHub />} />
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Router>
        </AppProvider>
      </AuthGate>
    </AuthProvider>
  );
};

export default App;
