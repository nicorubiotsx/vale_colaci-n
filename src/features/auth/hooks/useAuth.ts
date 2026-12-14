import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabaseClient } from '../../../config/supabaseClient';

export type AppRole = 'admin' | 'portero' | 'casino';

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string | null;
  readonly role: AppRole | null;
  readonly isLocalDemo: boolean;
}

const LOCAL_ROLE_STORAGE_KEY = 'cerovales_local_demo_role_v1';

const LOCAL_DEMO_USERS: Record<AppRole, AuthUser> = {
  admin: {
    id: 'local-admin',
    email: 'oficina@oroverde.local',
    fullName: 'Administración / Secretaria',
    role: 'admin',
    isLocalDemo: true,
  },
  portero: {
    id: 'local-portero',
    email: 'porteria@oroverde.local',
    fullName: 'Portería Casino (Celular)',
    role: 'portero',
    isLocalDemo: true,
  },
  casino: {
    id: 'local-casino',
    email: 'concesionario@casino.local',
    fullName: 'Concesionario Casino',
    role: 'casino',
    isLocalDemo: true,
  },
};

function readStoredLocalRole(): AppRole | null {
  try {
    const raw = sessionStorage.getItem(LOCAL_ROLE_STORAGE_KEY);
    if (raw === 'admin' || raw === 'portero' || raw === 'casino') {
      return raw;
    }
  } catch {
    // Ignorar si sessionStorage está restringido
  }
  return null;
}

export function useAuth() {
  const isCloud = supabaseClient !== null;

  const [user, setUser] = useState<AuthUser | null>(() => {
    if (isCloud) return null;
    const stored = readStoredLocalRole();
    return stored ? LOCAL_DEMO_USERS[stored] : null;
  });
  const [loading, setLoading] = useState<boolean>(isCloud);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadCloudProfile = useCallback(async (session: Session | null) => {
    if (!supabaseClient) return;
    if (!session?.user) {
      setUser(null);
      setLoading(false);
      return;
    }

    const { data, error } = await supabaseClient
      .from('profiles')
      .select('role, full_name, email')
      .eq('id', session.user.id)
      .maybeSingle();

    if (error) {
      setAuthError('No se pudo cargar tu perfil de acceso. Intenta nuevamente.');
      setUser({
        id: session.user.id,
        email: session.user.email ?? '',
        fullName: null,
        role: null,
        isLocalDemo: false,
      });
      setLoading(false);
      return;
    }

    const row = data as {
      role: AppRole | null;
      full_name: string | null;
      email: string | null;
    } | null;

    setUser({
      id: session.user.id,
      email: row?.email ?? session.user.email ?? '',
      fullName: row?.full_name ?? null,
      role: row?.role ?? null,
      isLocalDemo: false,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!supabaseClient) return;

    let active = true;

    void supabaseClient.auth.getSession().then(({ data }) => {
      if (active) {
        void loadCloudProfile(data.session);
      }
    });

    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (active) {
        void loadCloudProfile(session);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadCloudProfile]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!supabaseClient) return;
    setAuthError(null);
    const { error } = await supabaseClient.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setAuthError(
        error.message.toLowerCase().includes('invalid login')
          ? 'Correo o contraseña incorrectos.'
          : `Error al iniciar sesión: ${error.message}`,
      );
      throw error;
    }
  }, []);

  const signInLocalDemo = useCallback((role: AppRole) => {
    try {
      sessionStorage.setItem(LOCAL_ROLE_STORAGE_KEY, role);
    } catch {
      // Ignorar
    }
    setUser(LOCAL_DEMO_USERS[role]);
    setAuthError(null);
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
      setUser(null);
      return;
    }
    try {
      sessionStorage.removeItem(LOCAL_ROLE_STORAGE_KEY);
    } catch {
      // Ignorar
    }
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!supabaseClient) return;
    setLoading(true);
    const { data } = await supabaseClient.auth.getSession();
    await loadCloudProfile(data.session);
  }, [loadCloudProfile]);

  return {
    user,
    loading,
    isCloud,
    authError,
    signInWithPassword,
    signInLocalDemo,
    signOut,
    refreshProfile,
  };
}
