import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import { AlertCircle, X, Upload } from "lucide-react";
import { PanelContext, ActivityRecord, NotificationItem, sessionCache, initializeDefaultCache } from "./contexts";
import { Sidebar } from "./components/Sidebar";
import { StatusCard } from "./components/StatusCard";
import { CompanySwitch } from "./components/CompanySwitch";
import { DateRangeFilter } from "./components/DateRangeFilter";
import { AIWorkspace } from "./components/AIWorkspace";
import { OrganizationPage } from "./components/pages/OrganizationPage";
import { VendorPage } from "./components/pages/VendorPage";
import { PurchaseOrderPage } from "./components/pages/PurchaseOrderPage";
import { BillPage } from "./components/pages/BillPage";
import { InboxPage, initialItems, InboxItem } from "./components/pages/InboxPage";
import { ApprovalsPage } from "./components/pages/ApprovalsPage";
import { OverviewPage } from "./components/pages/OverviewPage";
import { LoginPage } from "./components/pages/LoginPage";
import { FSCPPage } from "./components/pages/FSCPPage";
import { FSCPUploadHistoryPage } from "./components/pages/fscp/FSCPUploadHistoryPage";
import { UserProfile } from "./components/UserProfile";
import { AROverviewPage } from "./ar/AROverviewPage";
import { ARInboxPage } from "./ar/ARInboxPage";
import { AROpenItemsPage } from "./ar/AROpenItemsPage";
import { ARCustomersPage } from "./ar/ARCustomersPage";
import { getArCompany, setArCompany } from "./ar/bucketConfig";
import { arVersion, subscribeAr } from "./ar/arStore";
import { PODetailPage } from "./components/pages/PODetailPage";
import { VendorDetailPage } from "./components/pages/VendorDetailPage";
import { BillDetailPage } from "./components/pages/BillDetailPage";
import { OrganizationEditPanel } from "./components/pages/OrganizationEditPanel";
import { ItemPage } from "./components/pages/ItemPage";
import { GoodsAndServicesPage } from "./components/pages/GoodsAndServicesPage";
import { CostAllocationPage } from "./components/pages/CostAllocationPage";
import { InternalPlanPage } from "./components/pages/InternalPlanPage";
import { RFQPage } from "./rfq/RFQPage";
import { RFQCompanySwitch } from "./rfq/RFQCompanySwitch";

function currentMonthRange() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from, to };
}

const purchaseOrderData = {
  title: "Purchase Order",
  items: [
    { label: "Draft", value: 24, color: "#888896" },
    { label: "Sent", value: 18, color: "#6b8cff" },
    { label: "Approved", value: 41, color: "#4ade80" },
    { label: "Rejected", value: 7, color: "#f87171" },
  ],
};

const invoiceData = {
  title: "Invoice",
  items: [
    { label: "Received", value: 33, color: "#6b8cff" },
    { label: "In Progress", value: 15, color: "#fbbf24" },
    { label: "Validated", value: 29, color: "#4ade80" },
    { label: "Rejected", value: 5, color: "#f87171" },
  ],
};

const approvalData = {
  title: "Approvals",
  items: [
    { label: "Awaiting Approval", value: 12, color: "#fbbf24" },
    { label: "Validated", value: 38, color: "#4ade80" },
    { label: "Change Request", value: 6, color: "#6b8cff" },
    { label: "Rejected", value: 4, color: "#f87171" },
  ],
};

const pageTitles: Record<string, string> = {
  Overview: "Overview",
  Approvals: "Approvals",
  Inbox: "Inbox",
  Report: "Report",
  Organization: "Organization",
  Vendor: "Vendor",
  "Purchase Order": "Purchase Order",
  Bill: "Bill",
  Item: "Item",
  "Goods and Services": "Goods and Services",
  "Cost Allocation": "Cost Allocation",
  "Internal Plan": "Internal Plan",
  RFQ: "RFQ",
  "Accounts Payable": "Accounts Payable",
  "AR Overview": "Overview",
  "AR Inbox": "AR WorkBench",
  "AR Open Items": "Open Items",
  Customer: "Customer",
  Cockpit: "Financial Statement Close Process",
  "Upload History": "Upload History",
};

const ALL_CARDS = [
  { id: "po",       label: "Purchase Order" },
  { id: "invoice",  label: "Invoice" },
  { id: "approval", label: "Approvals" },
];

export default function App() {
  // Trigger build change to force redeployment: version 0.0.2
  console.log("DataTwin Workspace Version: 0.0.2");
  const params = new URLSearchParams(window.location.search);
  const isWorkspace = params.get("mode") === "workspace";
  const workspaceModule = params.get("module");
  const workspaceIssueId = params.get("issueId");

  if (isWorkspace && workspaceModule === "fscp" && workspaceIssueId) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-background text-foreground font-sans">
        <FSCPPage workspaceIssueId={workspaceIssueId} />
      </div>
    );
  }

  const [activePanel, setActivePanel] = useState<"ai" | "activity" | null>(null);
  const [dockPosition, setDockPosition] = useState<"left" | "right">("right");
  const [currentUser, setCurrentUser] = useState<string>("Alex Johnson");
  const [activeRecord, setActiveRecord] = useState<ActivityRecord | null>(null);
  const [activeDetailRecord, setActiveDetailRecord] = useState<{ type: string; id: string; status?: string } | null>(null);
  const [fscpShowUploadModal, setFscpShowUploadModal] = useState(false);
  const [fscpInitialReconResult, setFscpInitialReconResult] = useState<{
    company?: string;
    financialPeriod?: string;
    kpi?: string;
    domain?: string;
    process?: string;
    issueId?: string;
  } | null>(null);
  const [headerAction, setHeaderAction] = useState<React.ReactNode>(null);
  useSyncExternalStore(subscribeAr, arVersion, arVersion); // AR company / settings changes re-render the header
  const [navContext, setNavContext] = useState<{
    previousModule: string | null;
    currentModule: string;
    detailPageOrigin: string | null;
  }>({
    previousModule: null,
    currentModule: "Overview",
    detailPageOrigin: null,
  });

  const openActivity = useCallback((record: ActivityRecord) => {
    setActiveRecord(record);
    setActivePanel("activity");
  }, []);

  const closeActivity = () => {
    setActivePanel(null);
  };

  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return sessionStorage.getItem("isLoggedIn") === "true";
  });

  const [showLoginToast, setShowLoginToast] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const refreshNotifications = () => {
    initializeDefaultCache();
    const items: NotificationItem[] = [];
    Object.entries(sessionCache).forEach(([recordId, data]) => {
      let recordType = "Organization";
      if (recordId.startsWith("PO-")) recordType = "Purchase Order";
      else if (recordId.startsWith("VND-")) recordType = "Vendor";
      else if (recordId.startsWith("Bill-") || recordId.startsWith("INV-")) recordType = "Bill";
      else if (recordId.startsWith("CT-")) recordType = "Contract";
      
      data.entries.forEach(entry => {
        if (entry.status === "open" || entry.status === "waiting") {
          items.push({
            recordId,
            recordType,
            actionId: entry.actionId,
            type: entry.type,
            content: entry.content,
            owner: entry.owner,
            status: entry.status
          });
        }
      });
    });
    setNotifications(items);
  };

  useEffect(() => {
    initializeDefaultCache();
    refreshNotifications();
  }, []);

  const navigateToRecord = useCallback((recordType: string, recordId: string) => {
    setNavContext(prev => ({
      ...prev,
      detailPageOrigin: prev.currentModule,
    }));
    setActiveDetailRecord({ type: recordType, id: recordId, status: "Approved" });
    openActivity({
      type: recordType,
      id: recordId,
      status: "Approved",
      createdBy: "Alex Johnson",
      createdDate: "Jun 01, 2026"
    });
  }, [openActivity]);

  const handleLogout = () => {
    sessionStorage.clear();
    setIsLoggedIn(false);
    setActivePanel(null);
    setActiveRecord(null);
    setActiveDetailRecord(null);
    setNavContext({
      previousModule: null,
      currentModule: "Overview",
      detailPageOrigin: null,
    });
    setActive("Overview");
    setHighlightId(undefined);
    setPoPrefill(undefined);
    setNavReferrer(undefined);
    setCustomizeOpen(false);
  };
  const [dark, setDark] = useState(() => {
    document.documentElement.classList.remove("dark");
    return false;
  });
  const [active, setActive] = useState("Overview");
  const [highlightId, setHighlightId] = useState<string | undefined>();
  const [dateRange, setDateRange] = useState(currentMonthRange);
  const [visibleCards, setVisibleCards] = useState<string[]>(["po", "invoice", "approval"]);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [poPrefill, setPoPrefill] = useState<Record<string, string> | undefined>();
  const customizeRef = useRef<HTMLDivElement>(null);
  const [inboxItems, setInboxItems] = useState<InboxItem[]>(initialItems);
  const [navReferrer, setNavReferrer] = useState<string | undefined>();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (customizeRef.current && !customizeRef.current.contains(e.target as Node)) setCustomizeOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Reset Activity Workspace and context on module/route change
  const prevActiveRef = useRef(active);
  useEffect(() => {
    if (prevActiveRef.current !== active) {
      if (activePanel === "activity") {
        setActivePanel(null);
      }
      setActiveRecord(null);
      setActiveDetailRecord(null);
      prevActiveRef.current = active;
    }
  }, [active, activePanel]);

  if (!isLoggedIn) {
    return (
      <LoginPage
        onLogin={() => {
          setIsLoggedIn(true);
          sessionStorage.setItem("isLoggedIn", "true");
          setShowLoginToast(true);
          setTimeout(() => setShowLoginToast(false), 8000);
        }}
      />
    );
  }

  function handleNavigate(page: string, id?: string, mode?: string) {
    setNavContext(prev => ({
      previousModule: prev.currentModule,
      currentModule: page,
      detailPageOrigin: null,
    }));
    setActive(page);
    setHighlightId(id);
    setNavReferrer(mode);
    if (mode?.startsWith("new_prefill:")) {
      try {
        const parsed = JSON.parse(mode.slice("new_prefill:".length)) as Record<string, string>;
        setPoPrefill(parsed);
      } catch { /* ignore */ }
    } else if (mode === "new") {
      setPoPrefill(undefined);
    }
  }



  function renderContent() {
    if (activeDetailRecord) {
      const { type, id, status } = activeDetailRecord;
      const handleClose = () => {
        setActiveDetailRecord(null);
        setActivePanel(null);
        setActiveRecord(null);
        setNavContext(prev => ({
          ...prev,
          detailPageOrigin: null,
        }));
      };

      switch (type) {
        case "Purchase Order":
          return (
            <PODetailPage
              poId={id}
              poStatus={status || "Approved"}
              onClose={handleClose}
            />
          );
        case "Vendor":
          return (
            <VendorDetailPage
              vendorId={id}
              onClose={handleClose}
            />
          );
        case "Bill":
        case "Invoice":
          return (
            <BillDetailPage
              billId={id}
              billStatus={status || "Received"}
              onClose={handleClose}
            />
          );
        case "Organization":
          return (
            <OrganizationEditPanel
              org={{ id, name: id, type: "", country: "", contact: "", status: status || "Active" }}
              onClose={handleClose}
              onSave={handleClose}
            />
          );
        case "Goods Receipt Note":
          return (
            <div className="flex flex-col justify-between p-6 bg-card border border-border rounded-xl h-full max-w-[600px] mx-auto my-8">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between border-b pb-3 border-border">
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--foreground)" }}>
                    Goods Receipt Note (GRN) Detail
                  </h3>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider bg-secondary px-2 py-0.5 rounded border border-border">
                    Mock Route
                  </span>
                </div>
                <div className="flex flex-col gap-2 p-4 rounded-lg bg-indigo-500/5 border border-indigo-500/10 text-xs">
                  <p className="font-semibold text-foreground">Navigation Structure Initialized</p>
                  <p className="text-muted-foreground leading-relaxed">
                    This GRN Detail module is not yet implemented. The application's navigation structure has been prepared to handle transitions for GRN ID: <span className="font-mono font-bold text-indigo-400">{id}</span> without affecting existing workflows.
                  </p>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }} className="mt-2">
                  <div>
                    <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em", display: "block" }}>GRN NUMBER</span>
                    <span className="font-mono text-sm text-foreground">{id}</span>
                  </div>
                  <div>
                    <span style={{ fontSize: 10, fontWeight: 600, color: "var(--muted-foreground)", letterSpacing: "0.07em", display: "block" }}>STATUS</span>
                    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] bg-emerald-500/10 text-emerald-400 font-medium">
                      <span className="rounded-full bg-emerald-400" style={{ width: 5, height: 5 }} /> Verified
                    </span>
                  </div>
                </div>
              </div>
              <button 
                onClick={handleClose} 
                className="w-full mt-6 px-4 py-2 bg-secondary border border-border text-foreground hover:bg-accent rounded-lg text-sm font-semibold transition-colors cursor-pointer"
              >
                Return to Bill Detail
              </button>
            </div>
          );
      }
    }

    switch (active) {
      case "Organization":
        return <OrganizationPage />;
      case "Vendor":
        return <VendorPage highlightId={highlightId} prefill={poPrefill} navReferrer={navReferrer} onBackToInbox={() => handleNavigate("Inbox")} />;
      case "Purchase Order":
        return (
          <PurchaseOrderPage
            highlightId={highlightId}
            prefill={poPrefill}
            navReferrer={navReferrer}
            onBackToInbox={() => handleNavigate("Inbox")}
            onBackToOverview={() => handleNavigate("Overview", undefined, "from_tree")}
          />
        );
      case "Bill":
        return (
          <BillPage
            highlightId={highlightId}
            prefill={poPrefill}
            navReferrer={navReferrer}
            onBackToInbox={() => handleNavigate("Inbox")}
            onBackToOverview={() => handleNavigate("Overview", undefined, "from_tree")}
          />
        );
      case "Item":
        return <ItemPage highlightId={highlightId} />;
      case "Goods and Services":
        return <GoodsAndServicesPage highlightId={highlightId} />;
      case "Cost Allocation":
        return <CostAllocationPage />;
      case "Internal Plan":
        return <InternalPlanPage />;
      case "RFQ":
        return <RFQPage />;
      case "Inbox":
        return <InboxPage items={inboxItems} setItems={setInboxItems} onNavigate={handleNavigate} />;
      case "AR Overview":
        return <AROverviewPage />;
      case "AR Inbox":
        return <ARInboxPage />;
      case "AR Open Items":
        return <AROpenItemsPage />;
      case "Customer":
        return <ARCustomersPage />;
      case "Approvals":
        return <ApprovalsPage />;
      case "Cockpit":
        return (
          <FSCPPage
            showUploadModal={fscpShowUploadModal}
            setShowUploadModal={setFscpShowUploadModal}
            initialReconResult={fscpInitialReconResult}
            onResetInitialReconResult={() => setFscpInitialReconResult(null)}
          />
        );
      case "Upload History":
        return (
          <FSCPUploadHistoryPage
            showUploadModal={fscpShowUploadModal}
            setShowUploadModal={setFscpShowUploadModal}
            onNavigateToCockpit={(result) => {
              setFscpInitialReconResult(result);
              handleNavigate("Cockpit");
            }}
          />
        );
      case "Overview":
        return (
          <OverviewPage
            onNavigate={handleNavigate}
            dateRange={dateRange}
            setDateRange={setDateRange}
            visibleCards={visibleCards}
            setVisibleCards={setVisibleCards}
            customizeOpen={customizeOpen}
            setCustomizeOpen={setCustomizeOpen}
            dark={dark}
          />
        );
      default:
        return (
          <main className="flex-1 overflow-y-auto px-8 py-6 flex items-center justify-center">
            <p style={{ fontSize: 13, color: "var(--muted-foreground)" }}>{active} — coming soon.</p>
          </main>
        );
    }
  }
  const isListPage = ["Organization", "Vendor", "Purchase Order", "Bill", "Item", "Goods and Services", "Upload History"].includes(active);

  return (
    <PanelContext.Provider value={{ 
      activePanel, 
      setActivePanel, 
      activeRecord, 
      openActivity, 
      closeActivity, 
      logout: handleLogout,
      pendingNotifications: notifications,
      refreshNotifications,
      navigateToRecord,
      activePage: active,
      setActivePage: setActive,
      unreadInboxCount: inboxItems.filter(i => i.unread).length,
      navigationContext: navContext,
      setNavigationContext: setNavContext,
      activeDetailRecord,
      setActiveDetailRecord,
      headerAction,
      setHeaderAction,
      currentUser,
      setCurrentUser,
    }}>
      <div
        className="flex h-screen w-full overflow-hidden"
        style={{ background: "var(--background)", fontFamily: "var(--font-family)" }}
      >
        <Sidebar
          dark={dark}
          onToggleDark={() => setDark((d) => !d)}
          active={navContext.currentModule}
          onSetActive={(l) => {
            setNavContext(prev => ({
              previousModule: prev.currentModule,
              currentModule: l,
              detailPageOrigin: null,
            }));
            setActive(l);
            setHighlightId(undefined);
            setActiveDetailRecord(null);
          }}
          inboxItems={inboxItems}
          setInboxItems={setInboxItems}
        />

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header
            className="flex items-center justify-between px-8"
            style={{ height: 56, borderBottom: "1px solid var(--border)", flexShrink: 0 }}
          >
            <div className="flex items-center gap-3">
              <h1 style={{ fontSize: 15, fontWeight: 600, color: "var(--foreground)", letterSpacing: "-0.01em" }}>
                {pageTitles[active]}
              </h1>
              {["Overview", "Inbox", "AR Overview", "AR Inbox", "AR Open Items", "Customer", "Approvals", "Vendor", "Purchase Order", "Bill", "Item", "Goods and Services", "Cockpit", "Upload History"].includes(active) && (
                <>
                  <span style={{ color: "var(--border)", fontSize: 18 }}>/</span>
                  {["AR Overview", "AR Inbox", "AR Open Items", "Customer"].includes(active)
                    ? <CompanySwitch value={getArCompany()} onChange={setArCompany} />
                    : <CompanySwitch />}
                </>
              )}
              {active === "RFQ" && (
                <>
                  <span style={{ color: "var(--border)", fontSize: 18 }}>/</span>
                  <RFQCompanySwitch />
                </>
              )}
            </div>
            <div className="flex items-center justify-end gap-4" style={{ width: 440, flexShrink: 0 }}>
              {headerAction || (active === "Cockpit" && (
                <button
                  onClick={() => setFscpShowUploadModal(true)}
                  className="page-header-action flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-1"
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    background: "var(--foreground)",
                    color: "var(--background)",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  <Upload size={13} />
                  Upload Documents
                </button>
              ))}
              <UserProfile size="md" />
            </div>
          </header>


          <div className="flex-1 flex flex-row min-h-0 overflow-hidden">
            {dockPosition === "left" ? (
              <>
                {true && (
                  <AIWorkspace 
                    onNavigate={handleNavigate} 
                    hasHeaderOffset={false} 
                    activePage={active} 
                    dockPosition={dockPosition}
                    onToggleDock={() => setDockPosition(p => p === "left" ? "right" : "left")}
                  />
                )}
                <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
                  {renderContent()}
                </div>
              </>
            ) : (
              <>
                <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden">
                  {renderContent()}
                </div>
                {true && (
                  <AIWorkspace 
                    onNavigate={handleNavigate} 
                    hasHeaderOffset={false} 
                    activePage={active} 
                    dockPosition={dockPosition}
                    onToggleDock={() => setDockPosition(p => p === "left" ? "right" : "left")}
                  />
                )}
              </>
            )}
          </div>
        </div>
        {/* Floating Welcome Toast on Login */}
        {showLoginToast && (
          <div
            className="fixed bottom-6 right-6 rounded-xl p-4 flex flex-col gap-2 transition-all duration-300"
            style={{
              background: "var(--card)",
              border: "1.5px solid var(--border)",
              boxShadow: "0 12px 32px rgba(0,0,0,0.12)",
              zIndex: 1000,
              maxWidth: 320,
            }}
          >
            <div className="flex items-center gap-2">
              <span className="p-1 rounded bg-amber-50 dark:bg-amber-950/20 text-amber-500">
                <AlertCircle size={16} />
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--foreground)" }}>Welcome back, Alex!</span>
              <button onClick={() => setShowLoginToast(false)} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)" }}>
                <X size={12} />
              </button>
            </div>
            <p className="m-0" style={{ fontSize: 11.5, color: "var(--muted-foreground)", lineHeight: 1.4 }}>
              You have {notifications.length} pending procurement items requiring your attention. Check the notification bell for details.
            </p>
          </div>
        )}
      </div>
    </PanelContext.Provider>
  );
}
