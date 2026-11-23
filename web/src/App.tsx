import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

const AgentLayout = lazy(() => import("./layouts/AgentLayout"));
const HelpCenterLayout = lazy(() => import("./layouts/HelpCenterLayout"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Dashboard = lazy(() => import("./pages/agent/Dashboard"));
const TicketList = lazy(() => import("./pages/agent/TicketList"));
const TicketDetail = lazy(() => import("./pages/agent/TicketDetail"));
const NewTicket = lazy(() => import("./pages/agent/NewTicket"));
const Customers = lazy(() => import("./pages/agent/Customers"));
const CustomerDetail = lazy(() => import("./pages/agent/CustomerDetail"));
const Organizations = lazy(() => import("./pages/agent/Organizations"));
const OrganizationDetail = lazy(() => import("./pages/agent/OrganizationDetail"));
const KnowledgeBase = lazy(() => import("./pages/agent/KnowledgeBase"));
const ArticleEditor = lazy(() => import("./pages/agent/ArticleEditor"));
const AdminLayout = lazy(() => import("./pages/agent/admin/AdminLayout"));
const Team = lazy(() => import("./pages/agent/admin/Team"));
const Groups = lazy(() => import("./pages/agent/admin/Groups"));
const Macros = lazy(() => import("./pages/agent/admin/Macros"));
const Views = lazy(() => import("./pages/agent/admin/Views"));
const Triggers = lazy(() => import("./pages/agent/admin/Triggers"));
const Sla = lazy(() => import("./pages/agent/admin/Sla"));
const SettingsPage = lazy(() => import("./pages/agent/admin/Settings"));
const HelpHome = lazy(() => import("./pages/help/Home"));
const CategoryPage = lazy(() => import("./pages/help/Category"));
const ArticlePage = lazy(() => import("./pages/help/Article"));
const SearchPage = lazy(() => import("./pages/help/Search"));
const SubmitRequest = lazy(() => import("./pages/help/SubmitRequest"));
const MyRequests = lazy(() => import("./pages/help/MyRequests"));
const RequestDetail = lazy(() => import("./pages/help/RequestDetail"));
const Appointments = lazy(() => import("./pages/help/Appointments"));
const AgentAppointments = lazy(() => import("./pages/agent/Appointments"));
const FollowUps = lazy(() => import("./pages/agent/FollowUps"));
const Channels = lazy(() => import("./pages/agent/admin/Channels"));

export default function App() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500" role="status">Loading page…</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<HelpCenterLayout />}>
          <Route index element={<HelpHome />} />
          <Route path="categories/:id" element={<CategoryPage />} />
          <Route path="articles/:id" element={<ArticlePage />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="requests/new" element={<SubmitRequest />} />
          <Route path="requests" element={<MyRequests />} />
          <Route path="requests/:id" element={<RequestDetail />} />
          <Route path="appointments" element={<Appointments />} />
        </Route>
        <Route path="/agent" element={<AgentLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="tickets" element={<TicketList />} />
          <Route path="tickets/new" element={<NewTicket />} />
          <Route path="tickets/:id" element={<TicketDetail />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/:id" element={<CustomerDetail />} />
          <Route path="organizations" element={<Organizations />} />
          <Route path="organizations/:id" element={<OrganizationDetail />} />
          <Route path="kb" element={<KnowledgeBase />} />
          <Route path="kb/articles/new" element={<ArticleEditor />} />
          <Route path="kb/articles/:id" element={<ArticleEditor />} />
          <Route path="appointments" element={<AgentAppointments />} />
          <Route path="follow-ups" element={<FollowUps />} />
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="team" replace />} />
            <Route path="team" element={<Team />} />
            <Route path="groups" element={<Groups />} />
            <Route path="macros" element={<Macros />} />
            <Route path="views" element={<Views />} />
            <Route path="triggers" element={<Triggers />} />
            <Route path="sla" element={<Sla />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="channels" element={<Channels />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
