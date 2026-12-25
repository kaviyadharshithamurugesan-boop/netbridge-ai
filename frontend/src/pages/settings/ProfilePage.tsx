import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  HelpCircle,
  Lock,
  LogOut,
  Palette,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { NetBuddyCard } from '../../components/NetBuddy';
import { SectionHeader } from '../../components/ui/Primitives';

export const ProfilePage: React.FC = () => {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const { profile, contacts, diary, achievements, routes } = useApp();
  const unlocked = achievements.filter((a) => a.unlocked).length;

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Explorer Account"
        title="Profile &amp; Preferences"
        subtitle="Manage your travel identity, emergency card, privacy consents, themes and local data."
      />

      <div className="nb-card flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-teal-muted to-sage-500 font-display text-2xl font-bold text-white shadow-sm">
            {profile.name.slice(0, 1)}
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">{profile.name}</h2>
            <p className="text-xs text-ink-soft">{profile.email} · {profile.homeBase}</p>
            <p className="mt-1 text-[11px] font-semibold text-teal-deep">
              Primary SIM: {profile.preferredOperator} · Fallback SIM: {profile.secondaryOperator} · Blood: {profile.bloodGroup}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/account-settings" className="rounded-full bg-teal-muted px-4 py-2 text-xs font-bold text-white">
            Edit Profile
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/30 bg-white px-4 py-2 text-xs font-bold text-ink-soft transition hover:bg-coral-soft hover:text-coral-deep"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      <NetBuddyCard
        mood="greeting"
        size="md"
        message={`You have ${unlocked} unlocked badges, ${diary.length} diary entries and ${contacts.length} trusted contacts protecting your journeys!`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Trusted Contacts', value: contacts.length, to: '/trusted-contacts', icon: Users },
          { label: 'Saved Routes', value: routes.filter((r) => r.saved).length, to: '/saved-routes', icon: ShieldCheck },
          { label: 'Journey Diary', value: diary.length, to: '/journey-diary', icon: BookOpen },
          { label: 'Badges Unlocked', value: `${unlocked}/${achievements.length}`, to: '/achievements', icon: Award },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to} className="nb-card nb-card-hover rounded-3xl p-5">
              <Icon className="h-5 w-5 text-teal-muted" />
              <p className="mt-2 font-display text-2xl font-bold text-ink">{item.value}</p>
              <p className="text-xs text-ink-soft">{item.label}</p>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {[
          { to: '/privacy-settings', title: 'Privacy & Consent Controls', desc: 'Location sharing, community consent, export & delete.', icon: Lock },
          { to: '/theme-settings', title: 'Theme & Motion Settings', desc: 'Cream Sage, Mist Teal, Meadow & Sand themes + reduced motion.', icon: Palette },
          { to: '/account-settings', title: 'Account & Emergency Card', desc: 'Edit SIM preferences, blood group, allergies & local data.', icon: Settings },
          { to: '/help-support', title: 'Help & Architecture Matrix', desc: 'See what is Live vs Demo vs Native Android Required.', icon: HelpCircle },
        ].map((m) => {
          const Icon = m.icon;
          return (
            <Link key={m.to} to={m.to} className="nb-card nb-card-hover flex items-start gap-3.5 rounded-3xl p-5">
              <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-sage-100 text-teal-deep">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-ink">{m.title}</h3>
                <p className="mt-0.5 text-xs text-ink-soft">{m.desc}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};
