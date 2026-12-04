import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { activeMemberships, resolveMode, type Mode } from './mode';

export type Profile = { id: string; display_name: string; email: string | null; phone_e164: string | null; last_active_mode: string; last_active_org_id: string | null };
export type Membership = {
  id: string; org_id: string; role: string; status: string; bookable: boolean;
  organizations: { id: string; name: string; kind: 'solo' | 'salon'; verification_status: string } | null;
  provider_profiles: { id: string; public_name: string } | null;
};

type Ctx = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  memberships: Membership[];
  mode: Mode;
  activeMembership: Membership | null;
  setMode: (m: Mode) => Promise<void>;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [mode, setModeState] = useState<Mode>('consumer');
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined); // 已載入資料的帳號

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;

  const fetchAccount = useCallback(async (id: string) => {
    const [p, m] = await Promise.all([
      supabase.from('users').select('id, display_name, email, phone_e164, last_active_mode, last_active_org_id').eq('id', id).maybeSingle(),
      supabase.from('memberships')
        .select('id, org_id, role, status, bookable, organizations(id, name, kind, verification_status), provider_profiles(id, public_name)')
        .eq('user_id', id).in('status', ['active', 'invited']).order('created_at'),
    ]);
    return { profile: (p.data as Profile) ?? null, memberships: (m.data ?? []) as unknown as Membership[] };
  }, []);

  const apply = useCallback((id: string, d: { profile: Profile | null; memberships: Membership[] }) => {
    setProfile(d.profile);
    setMemberships(d.memberships);
    setModeState(resolveMode(d.profile?.last_active_mode, d.memberships));
    setLoadedFor(id);
  }, []);

  // 登入的帳號改變時載入資料（未登入時不載入，下方直接以「沒有資料」呈現）
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    fetchAccount(uid).then((d) => { if (!cancelled) apply(uid, d); });
    return () => { cancelled = true; };
  }, [uid, fetchAccount, apply]);

  const refresh = useCallback(async () => {
    if (uid) apply(uid, await fetchAccount(uid));
  }, [uid, fetchAccount, apply]);

  // 只採用「目前這個帳號」載入的資料，換帳號或登出時不會殘留上一位的資料
  const fresh = !!uid && loadedFor === uid;
  const myProfile = fresh ? profile : null;
  const myMemberships = useMemo(() => (fresh ? memberships : []), [fresh, memberships]);
  const myMode: Mode = fresh ? mode : 'consumer';
  const active = activeMemberships(myMemberships);
  const activeMembership = active.find((m) => m.org_id === myProfile?.last_active_org_id) ?? active[0] ?? null;

  const setMode = useCallback(async (next: Mode) => {
    if (!uid) return;
    const target = next === 'provider' && active.length === 0 ? 'consumer' : next;
    setModeState(target); // 先切換畫面，再背景寫回伺服器（下次開 App、換手機都記得）
    await supabase.from('users').update({ last_active_mode: target, last_active_org_id: activeMembership?.org_id ?? null }).eq('id', uid);
  }, [uid, active.length, activeMembership?.org_id]);

  const signOut = useCallback(async () => { await supabase.auth.signOut(); }, []);

  const value = useMemo<Ctx>(() => ({
    loading: !authReady || (!!uid && loadedFor !== uid),
    session, profile: myProfile, memberships: myMemberships, mode: myMode, activeMembership, setMode, refresh, signOut,
  }), [authReady, uid, loadedFor, session, myProfile, myMemberships, myMode, activeMembership, setMode, refresh, signOut]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const c = useContext(SessionContext);
  if (!c) throw new Error('useSession must be used inside SessionProvider');
  return c;
}
