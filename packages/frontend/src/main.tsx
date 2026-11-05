import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { I18nProvider } from "@/i18n";
import { Layout } from "@/components/Layout";
import { Overview } from "@/pages/Overview";
import { Treasury } from "@/pages/Treasury";
import { Wallets } from "@/pages/Wallets";
import { Transactions } from "@/pages/Transactions";
import { Liquidity } from "@/pages/Liquidity";
import { Reconciliation } from "@/pages/Reconciliation";
import { OnOffRamp } from "@/pages/OnOffRamp";
import { Activity } from "@/pages/Activity";
import "./index.css";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <Overview /> },
      { path: "treasury", element: <Treasury /> },
      { path: "wallets", element: <Wallets /> },
      { path: "transactions", element: <Transactions /> },
      { path: "liquidity", element: <Liquidity /> },
      { path: "reconciliation", element: <Reconciliation /> },
      { path: "onofframp", element: <OnOffRamp /> },
      { path: "activity", element: <Activity /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>
  </StrictMode>,
);
