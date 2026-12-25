import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthPage } from './pages/auth/AuthPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { RoutePlannerPage } from './pages/network/RoutePlannerPage';
import { NetworkIntelligencePage } from './pages/network/NetworkIntelligencePage';
import { NetworkAnalyticsPage } from './pages/network/NetworkAnalyticsPage';
import { CoverageExplorerPage } from './pages/network/CoverageExplorerPage';
import { OperatorComparisonPage } from './pages/network/OperatorComparisonPage';
import { DeadZonesPage } from './pages/network/DeadZonesPage';
import { SignalRecoveryPage } from './pages/network/SignalRecoveryPage';
import { SavedRoutesPage } from './pages/network/SavedRoutesPage';
import { CommunityMapPage } from './pages/network/CommunityMapPage';
import { SafetyCenterPage } from './pages/safety/SafetyCenterPage';
import { EmergencySosPage } from './pages/safety/EmergencySosPage';
import { EmergencyHistoryPage } from './pages/safety/EmergencyHistoryPage';
import { LiveLocationPage } from './pages/safety/LiveLocationPage';
import { TrustedContactsPage } from './pages/safety/TrustedContactsPage';
import { JourneyDiaryPage } from './pages/fun/JourneyDiaryPage';
import { JourneyReportsPage } from './pages/fun/JourneyReportsPage';
import { TravelStatsPage } from './pages/fun/TravelStatsPage';
import { AchievementsPage } from './pages/fun/AchievementsPage';
import { RouteChallengesPage } from './pages/fun/RouteChallengesPage';
import { DigitalPostcardsPage } from './pages/fun/DigitalPostcardsPage';
import { TravelMemoriesPage } from './pages/fun/TravelMemoriesPage';
import { ProfilePage } from './pages/settings/ProfilePage';
import { NotificationsPage } from './pages/settings/NotificationsPage';
import { PrivacySettingsPage } from './pages/settings/PrivacySettingsPage';
import { ThemeSettingsPage } from './pages/settings/ThemeSettingsPage';
import { AccountSettingsPage } from './pages/settings/AccountSettingsPage';
import { HelpSupportPage } from './pages/settings/HelpSupportPage';

export function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            {/* Public authentication routes */}
            <Route path="/login" element={<AuthPage initialMode="login" />} />
            <Route path="/signup" element={<AuthPage initialMode="signup" />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* All existing application pages protected behind Supabase Auth */}
            <Route
              path="/*"
              element={
                <ProtectedRoute>
                  <Layout>
                    <Routes>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/explore" element={<ExplorePage />} />
                      <Route path="/route-planner" element={<RoutePlannerPage />} />
                      <Route path="/safety" element={<SafetyCenterPage />} />
                      <Route path="/profile" element={<ProfilePage />} />

                      {/* Network Intelligence */}
                      <Route path="/network-intelligence" element={<NetworkIntelligencePage />} />
                      <Route path="/network-analytics" element={<NetworkAnalyticsPage />} />
                      <Route path="/coverage-explorer" element={<CoverageExplorerPage />} />
                      <Route path="/operator-comparison" element={<OperatorComparisonPage />} />
                      <Route path="/dead-zones" element={<DeadZonesPage />} />
                      <Route path="/signal-recovery" element={<SignalRecoveryPage />} />
                      <Route path="/saved-routes" element={<SavedRoutesPage />} />
                      <Route path="/community-map" element={<CommunityMapPage />} />

                      {/* Safety & Communication */}
                      <Route path="/emergency-sos" element={<EmergencySosPage />} />
                      <Route path="/emergency-history" element={<EmergencyHistoryPage />} />
                      <Route path="/live-location" element={<LiveLocationPage />} />
                      <Route path="/trusted-contacts" element={<TrustedContactsPage />} />

                      {/* Fun & Travel */}
                      <Route path="/journey-diary" element={<JourneyDiaryPage />} />
                      <Route path="/journey-reports" element={<JourneyReportsPage />} />
                      <Route path="/travel-stats" element={<TravelStatsPage />} />
                      <Route path="/achievements" element={<AchievementsPage />} />
                      <Route path="/route-challenges" element={<RouteChallengesPage />} />
                      <Route path="/digital-postcards" element={<DigitalPostcardsPage />} />
                      <Route path="/travel-memories" element={<TravelMemoriesPage />} />

                      {/* Settings & Support */}
                      <Route path="/notifications" element={<NotificationsPage />} />
                      <Route path="/privacy-settings" element={<PrivacySettingsPage />} />
                      <Route path="/theme-settings" element={<ThemeSettingsPage />} />
                      <Route path="/account-settings" element={<AccountSettingsPage />} />
                      <Route path="/help-support" element={<HelpSupportPage />} />

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Layout>
                </ProtectedRoute>
              }
            />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
