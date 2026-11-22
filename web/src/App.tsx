import { Navigate, Route, Routes } from "react-router-dom";
import AgentLayout from "./layouts/AgentLayout";
import HelpCenterLayout from "./layouts/HelpCenterLayout";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/agent/Dashboard";
import TicketList from "./pages/agent/TicketList";
import TicketDetail from "./pages/agent/TicketDetail";
import NewTicket from "./pages/agent/NewTicket";
import Customers from "./pages/agent/Customers";
import CustomerDetail from "./pages/agent/CustomerDetail";
import Organizations from "./pages/agent/Organizations";
import OrganizationDetail from "./pages/agent/OrganizationDetail";
import KnowledgeBase from "./pages/agent/KnowledgeBase";
import ArticleEditor from "./pages/agent/ArticleEditor";
import AdminLayout from "./pages/agent/admin/AdminLayout";
import Team from "./pages/agent/admin/Team";
import Groups from "./pages/agent/admin/Groups";
import Macros from "./pages/agent/admin/Macros";
import Views from "./pages/agent/admin/Views";
import Triggers from "./pages/agent/admin/Triggers";
import Sla from "./pages/agent/admin/Sla";
import SettingsPage from "./pages/agent/admin/Settings";
import HelpHome from "./pages/help/Home";
import CategoryPage from "./pages/help/Category";
import ArticlePage from "./pages/help/Article";
import SearchPage from "./pages/help/Search";
import SubmitRequest from "./pages/help/SubmitRequest";
import MyRequests from "./pages/help/MyRequests";
import RequestDetail from "./pages/help/RequestDetail";

export default function App() {
  return (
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
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="team" replace />} />
          <Route path="team" element={<Team />} />
          <Route path="groups" element={<Groups />} />
          <Route path="macros" element={<Macros />} />
          <Route path="views" element={<Views />} />
          <Route path="triggers" element={<Triggers />} />
          <Route path="sla" element={<Sla />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
