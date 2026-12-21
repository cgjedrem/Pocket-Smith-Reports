import { createBrowserRouter, Navigate } from "react-router-dom";

import { AppLayout } from "@/layouts/AppLayout";
import { BillsPage } from "@/pages/BillsPage";
import { BillsPreviewPage } from "@/pages/BillsPreviewPage";
import { BudgetPage } from "@/pages/BudgetPage";
import { DocsPage } from "@/pages/DocsPage";
import { DataCoveragePage } from "@/pages/DataCoveragePage";
import { LifestyleCreepPage } from "@/pages/LifestyleCreepPage";
import { MegaReportsPage } from "@/pages/MegaReportsPage";
import { MonthlyReportsPage } from "@/pages/MonthlyReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { SyncPage } from "@/pages/SyncPage";

// Router — / redirects to /sync.
export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/sync" replace /> },
      { path: "sync", element: <SyncPage /> },
      { path: "reports", element: <MonthlyReportsPage /> },
      { path: "mega-reports", element: <MegaReportsPage /> },
      { path: "bills", element: <BillsPage /> },
      { path: "budget", element: <BudgetPage /> },
      { path: "data-coverage", element: <DataCoveragePage /> },
      { path: "bills-preview", element: <BillsPreviewPage /> },
      { path: "lifestyle-creep", element: <LifestyleCreepPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "docs", element: <DocsPage /> },
    ],
  },
]);
