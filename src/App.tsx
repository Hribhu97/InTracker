import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  LayoutDashboard,
  FileText,
  Clock,
  MessageSquare,
  Users,
  BarChart3,
  Settings,
  Plus,
  LogOut,
  Bell,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import { fetchIntegrationStatus } from './lib/api';
import {
  deleteQuotationAndRelated,
  ensureUserProfile,
  loadSampleContractorData,
  loadWorkspaceData,
  markNotificationRead,
  markQuotationOutcome,
  toggleQuotationAutomation,
} from './lib/firestoreService';
import { ACTIVE_QUOTATION_STATUSES } from './lib/validation';
import { LandingPage } from './components/LandingPage';
import { OnboardingFlow } from './components/OnboardingFlow';
import { OverviewSection, QuotationsSection } from './components/OverviewAndQuotes';
import { AutomationSection } from './components/AutomationView';
import { CustomersSection, InboxSection } from './components/InboxAndCustomers';
import { AnalyticsSection, SettingsSection } from './components/AnalyticsAndSettings';
import { QuotationModal } from './components/QuotationModal';
import { SendFollowupModal } from './components/SendFollowupModal';
import { NoticeBanner, primaryBtnClass } from './components/ui';
import type {
  ActivityLog,
  Business,
  BusinessMember,
  ConversationMessage,
  Customer,
  DashboardSection,
  FollowupMessage,
  FollowupSequence,
  IntegrationStatus,
  NotificationItem,
  Quotation,
  QuotationStatus,
  Subscription,
  UserProfile,
} from './types';

const NAV_ITEMS: Array<{ id: DashboardSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'quotations', label: 'Quotations', icon: FileText },
  { id: 'automation', label: 'Automation', icon: Clock },
  { id: 'inbox', label: 'Replies', icon: MessageSquare },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [business, setBusiness] = useState<Business | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [sequence, setSequence] = useState<FollowupSequence | null>(null);
  const [messages, setMessages] = useState<FollowupMessage[]>([]);
  const [conversations, setConversations] = useState<ConversationMessage[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    gemini: true,
    resend: false,
    stripe: false,
    cron: false,
  });

  const [section, setSection] = useState<DashboardSection>('overview');
  const [statusFilter, setStatusFilter] = useState<QuotationStatus | 'All'>('All');
  const [toast, setToast] = useState<{ tone: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quotation | null>(null);
  const [followupQuote, setFollowupQuote] = useState<Quotation | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'warning' | 'error' = 'success') => {
    setToast({ text, tone });
  }, []);

  const refreshWorkspace = useCallback(
    async (uid: string, businessId: string, toastMessage?: string) => {
      setWorkspaceLoading(true);
      try {
        const [data, flags] = await Promise.all([
          loadWorkspaceData(uid, businessId),
          fetchIntegrationStatus().catch(() => ({
            gemini: false,
            resend: false,
            stripe: false,
            cron: false,
          })),
        ]);
        setBusiness(data.business);
        setSubscription(data.subscription);
        setCustomers(data.customers);
        setQuotations(data.quotations);
        setSequence(data.sequence);
        setMessages(data.messages);
        setConversations(data.conversations);
        setNotifications(data.notifications);
        setActivityLogs(data.activityLogs);
        setMembers(data.members);
        setIntegrations(flags);
        if (toastMessage) showToast(toastMessage, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load workspace data.';
        showToast(msg, 'error');
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setBusiness(null);
        setAuthReady(true);
        return;
      }

      try {
        const ensured = await ensureUserProfile({
          uid: nextUser.uid,
          email: nextUser.email || '',
          displayName: nextUser.displayName || '',
          photoURL: nextUser.photoURL || '',
        });
        setProfile(ensured);
        const flags = await fetchIntegrationStatus().catch(() => ({
          gemini: false,
          resend: false,
          stripe: false,
          cron: false,
        }));
        setIntegrations(flags);
        if (ensured.onboardingComplete && ensured.businessId) {
          await refreshWorkspace(nextUser.uid, ensured.businessId);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to initialize your account.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [refreshWorkspace]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSection('overview');
    setToast(null);
  };

  const handleReload = useCallback(
    async (msg?: string) => {
      if (user && business) {
        await refreshWorkspace(user.uid, business.businessId, msg);
      }
    },
    [user, business, refreshWorkspace],
  );

  const activeCount = useMemo(
    () => quotations.filter((q) => ACTIVE_QUOTATION_STATUSES.includes(q.status)).length,
    [quotations],
  );

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const unreadReplyCount = useMemo(
    () => conversations.filter((c) => c.direction === 'inbound' && !c.read).length,
    [conversations],
  );

  const scheduledForFollowupQuote = useMemo(() => {
    if (!followupQuote) return null;
    return (
      messages.find(
        (m) => m.quotationId === followupQuote.quotationId && m.deliveryStatus === 'scheduled',
      ) || null
    );
  }, [followupQuote, messages]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center">
        <p className="text-sm text-[#526058]">Loading InTracker…</p>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <LandingPage
        onStartAuth={() => void handleSignIn()}
        authLoading={authLoading}
        authError={authError}
      />
    );
  }

  if (!profile.onboardingComplete || !profile.businessId || !business) {
    if (workspaceLoading && profile.businessId) {
      return (
        <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center">
          <p className="text-sm text-[#526058]">Loading your workspace…</p>
        </div>
      );
    }
    return (
      <OnboardingFlow
        uid={user.uid}
        userEmail={user.email || ''}
        integrations={integrations}
        onCompleted={async (businessId) => {
          setProfile((prev) => (prev ? { ...prev, businessId, onboardingComplete: true } : prev));
          await refreshWorkspace(user.uid, businessId, 'Workspace ready. Never let a quotation go cold.');
        }}
      />
    );
  }

  const sectionMeta: Record<DashboardSection, { title: string; subtitle: string }> = {
    overview: { title: 'Overview', subtitle: `${business.name} · ${business.timezone}` },
    quotations: { title: 'Quotations', subtitle: `${activeCount} active · ${subscription?.plan.toUpperCase() || 'FREE'} plan` },
    automation: { title: 'Follow-up Automation', subtitle: 'Sequence templates, consent gates, and scheduler' },
    inbox: { title: 'Customer Replies', subtitle: 'Conversations and automatic follow-up pauses' },
    customers: { title: 'Customers', subtitle: `${customers.length} contact${customers.length === 1 ? '' : 's'}` },
    analytics: { title: 'Revenue Analytics', subtitle: 'Transparent attribution across won estimates' },
    settings: { title: 'Settings', subtitle: 'Profile, billing, integrations, and team' },
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#1C2420] flex">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-[240px] shrink-0 flex-col bg-[#FBFCFA] border-r border-[#DFE4E0] sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-[#DFE4E0]">
          <button
            type="button"
            onClick={() => setSection('overview')}
            className="text-lg font-bold tracking-tight text-[#1C4430] whitespace-nowrap cursor-pointer"
          >
            InTracker
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E5ECE8] text-[#1C4430]'
                    : 'text-[#526058] hover:text-[#1C2420] hover:bg-[#F1F5F2]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'inbox' && unreadReplyCount > 0 && (
                  <span className="font-mono tabular-nums text-xs text-[#1C4430]">
                    {unreadReplyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#DFE4E0] space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#1C2420] truncate">{business.name}</p>
            <p className="text-xs text-[#526058] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[40px] px-3 py-2 flex items-center gap-2 text-xs font-medium text-[#526058] hover:text-[#1C2420] hover:bg-[#F1F5F2] rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 bg-[#F6F7F5]/95 border-b border-[#DFE4E0] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-[#1C2420] truncate">
              {sectionMeta[section].title}
            </h1>
            <p className="text-xs text-[#526058] truncate hidden sm:block">
              {sectionMeta[section].subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
              aria-label="Notifications"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md border border-[#DFE4E0] bg-[#FBFCFA] text-[#526058] hover:text-[#1C2420] cursor-pointer relative"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-2 right-2 text-[10px] font-mono font-semibold text-[#1C4430]">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden z-40">
                <div className="px-4 py-3 border-b border-[#DFE4E0] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1C2420]">Notifications</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-[#526058] hover:text-[#1C2420] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#DFE4E0]">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-[#526058]">No notifications yet.</p>
                  ) : (
                    notifications.slice(0, 10).map((n) => (
                      <button
                        key={n.notificationId}
                        type="button"
                        onClick={async () => {
                          if (!n.read) {
                            await markNotificationRead(n.notificationId);
                            await handleReload();
                          }
                          setNotifOpen(false);
                          if (n.type === 'reply') setSection('inbox');
                          else setSection('quotations');
                        }}
                        className={`w-full text-left p-3.5 text-xs hover:bg-[#F1F5F2] cursor-pointer ${
                          n.read ? 'opacity-70' : 'bg-[#F1F5F2]/50'
                        }`}
                      >
                        <p className="font-medium text-[#1C2420]">{n.title}</p>
                        <p className="text-[#526058] mt-0.5">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingQuote(null);
                setQuoteModalOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add quotation</span>
              <span className="sm:hidden">Quote</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-5">
          {toast && (
            <NoticeBanner
              tone={toast.tone}
              message={toast.text}
              onDismiss={() => setToast(null)}
            />
          )}

          {workspaceLoading && quotations.length === 0 ? (
            <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-8 text-sm text-[#526058]">
              Syncing your workspace…
            </div>
          ) : (
            <>
              {section === 'overview' && (
                <OverviewSection
                  business={business}
                  quotations={quotations}
                  messages={messages}
                  conversations={conversations}
                  loadingDemo={loadingDemo}
                  onLoadDemo={async () => {
                    setLoadingDemo(true);
                    try {
                      await loadSampleContractorData({ uid: user.uid, business });
                      await handleReload('Loaded sample contractor records.');
                    } finally {
                      setLoadingDemo(false);
                    }
                  }}
                  onAddQuote={() => {
                    setEditingQuote(null);
                    setQuoteModalOpen(true);
                  }}
                  onNavigate={setSection}
                  onSendFollowup={(q) => setFollowupQuote(q)}
                  onSelectStatusFilter={setStatusFilter}
                />
              )}

              {section === 'quotations' && (
                <QuotationsSection
                  business={business}
                  quotations={quotations}
                  conversations={conversations}
                  messages={messages}
                  statusFilter={statusFilter}
                  onStatusFilterChange={setStatusFilter}
                  onAddQuote={() => {
                    setEditingQuote(null);
                    setQuoteModalOpen(true);
                  }}
                  onEditQuote={(q) => {
                    setEditingQuote(q);
                    setQuoteModalOpen(true);
                  }}
                  onSendFollowup={(q) => setFollowupQuote(q)}
                  onToggleAutomation={async (q) => {
                    const nextState = q.automationStatus === 'paused' ? 'active' : 'paused';
                    await toggleQuotationAutomation({
                      uid: user.uid,
                      businessId: business.businessId,
                      actorEmail: user.email || undefined,
                      quotation: q,
                      nextState,
                    });
                    await handleReload(
                      nextState === 'paused'
                        ? `Paused follow-ups for ${q.customerName}.`
                        : `Resumed follow-ups for ${q.customerName}.`,
                    );
                  }}
                  onMarkOutcome={async (q, outcome) => {
                    const pendingMessageIds = messages
                      .filter((m) => m.quotationId === q.quotationId && m.deliveryStatus === 'scheduled')
                      .map((m) => m.messageId);
                    await markQuotationOutcome({
                      uid: user.uid,
                      businessId: business.businessId,
                      actorEmail: user.email || undefined,
                      quotation: q,
                      outcome,
                      pendingMessageIds,
                    });
                    await handleReload(`Marked quotation for ${q.customerName} as ${outcome}. Follow-ups stopped.`);
                  }}
                  onDeleteQuote={async (q) => {
                    const messageIds = messages
                      .filter((m) => m.quotationId === q.quotationId)
                      .map((m) => m.messageId);
                    await deleteQuotationAndRelated({ quotationId: q.quotationId, messageIds });
                    await handleReload(`Deleted quotation for ${q.customerName}.`);
                  }}
                />
              )}

              {section === 'automation' && (
                <AutomationSection
                  uid={user.uid}
                  actorEmail={user.email || undefined}
                  business={business}
                  sequence={sequence}
                  quotations={quotations}
                  messages={messages}
                  integrations={integrations}
                  onReload={handleReload}
                />
              )}

              {section === 'inbox' && (
                <InboxSection
                  uid={user.uid}
                  actorEmail={user.email || undefined}
                  business={business}
                  quotations={quotations}
                  messages={messages}
                  conversations={conversations}
                  integrations={integrations}
                  onReload={handleReload}
                />
              )}

              {section === 'customers' && (
                <CustomersSection
                  uid={user.uid}
                  business={business}
                  customers={customers}
                  quotations={quotations}
                  conversations={conversations}
                  onReload={handleReload}
                />
              )}

              {section === 'analytics' && (
                <AnalyticsSection
                  business={business}
                  quotations={quotations}
                  messages={messages}
                  conversations={conversations}
                />
              )}

              {section === 'settings' && (
                <SettingsSection
                  uid={user.uid}
                  business={business}
                  subscription={subscription}
                  members={members}
                  activityLogs={activityLogs}
                  integrations={integrations}
                  onReload={handleReload}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (compact <= 15% height, 44px+ touch targets) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#FBFCFA] border-t border-[#DFE4E0] grid grid-cols-5"
      >
        {[
          NAV_ITEMS[0],
          NAV_ITEMS[1],
          NAV_ITEMS[2],
          NAV_ITEMS[3],
          NAV_ITEMS[6],
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#1C4430]' : 'text-[#526058]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <QuotationModal
        open={quoteModalOpen}
        onClose={() => {
          setQuoteModalOpen(false);
          setEditingQuote(null);
        }}
        uid={user.uid}
        actorEmail={user.email || undefined}
        business={business}
        sequence={sequence}
        subscription={subscription}
        activeCount={activeCount}
        customers={customers}
        editing={editingQuote}
        onSaved={async (msg) => {
          await handleReload(msg);
        }}
      />

      <SendFollowupModal
        open={Boolean(followupQuote)}
        onClose={() => setFollowupQuote(null)}
        uid={user.uid}
        actorEmail={user.email || undefined}
        business={business}
        quotation={followupQuote}
        scheduledMessage={scheduledForFollowupQuote}
        conversations={conversations}
        integrations={integrations}
        onCompleted={async (msg) => {
          await handleReload(msg);
        }}
      />
    </div>
  );
}
