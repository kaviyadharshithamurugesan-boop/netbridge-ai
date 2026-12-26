import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { setAuthToken } from '../services/api';

interface AuthResult {
  error: string | null;
  needsEmailVerification?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string, fullName: string) => Promise<AuthResult>;
  resendConfirmationEmail: (email: string) => Promise<AuthResult>;
  resetPasswordForEmail: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  clearPasswordRecovery: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  useEffect(() => {
    if (!supabase) {
      setAuthToken(null);
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthToken(data.session?.access_token ?? null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setAuthToken(nextSession?.access_token ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase Authentication is not configured yet. Please check environment variables.' };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { error: error.message };
    }
    if (data.session?.access_token) {
      setAuthToken(data.session.access_token);
    }
    setIsPasswordRecovery(false);
    return { error: null };
  };

  const signUp = async (email: string, password: string, fullName: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase Authentication is not configured yet. Please check environment variables.' };
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          // Display label only — NEVER used for backend authorization or RLS policies!
          display_name: fullName.trim(),
        },
      },
    });
    if (error) {
      return { error: error.message };
    }
    // With Email Confirmation ON, session is null until the user verifies their email.
    if (!data.session) {
      return { error: null, needsEmailVerification: true };
    }
    setAuthToken(data.session.access_token);
    return { error: null, needsEmailVerification: false };
  };

  const resendConfirmationEmail = async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase Authentication is not configured yet. Please check environment variables.' };
    }
    const trimmed = email.trim();
    if (!trimmed) {
      return { error: 'Please enter your email address first.' };
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: trimmed,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const resetPasswordForEmail = async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase Authentication is not configured yet. Please check environment variables.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const updatePassword = async (newPassword: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase Authentication is not configured yet. Please check environment variables.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const signOut = async () => {
    setAuthToken(null);
    setSession(null);
    setIsPasswordRecovery(false);
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading,
        configured: isSupabaseConfigured,
        isPasswordRecovery,
        signIn,
        signUp,
        resendConfirmationEmail,
        resetPasswordForEmail,
        updatePassword,
        clearPasswordRecovery: () => setIsPasswordRecovery(false),
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
