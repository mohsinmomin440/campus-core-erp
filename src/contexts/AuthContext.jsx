import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  isSupabaseConfigured,
  rawSupabase,
  setActiveTenantScope,
  supabase,
} from '@/lib/supabaseClient';
import { ROLES } from '@/utils/constants';
import { logAuditEvent } from '@/services/auditService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [roles, setRoles] = useState([]);
  const [primaryRole, setPrimaryRole] = useState(null);
  const [departmentIds, setDepartmentIds] = useState([]);
  const [university, setUniversity] = useState(null);
  const [selectedUniversityId, setSelectedUniversityId] = useState(null);
  const [roleEntities, setRoleEntities] = useState({ student: null, faculty: null, parent: null });
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const contextLoadSequence = useRef(0);

  const clearAuthState = useCallback(() => {
    setActiveTenantScope({ isPlatformSuperAdmin: false, activeUniversityId: null });
    setSession(null);
    setUser(null);
    setProfile(null);
    setRoles([]);
    setPrimaryRole(null);
    setDepartmentIds([]);
    setUniversity(null);
    setSelectedUniversityId(null);
    setRoleEntities({ student: null, faculty: null, parent: null });
  }, []);

  const loadUserContext = useCallback(
    async (authUser) => {
      const loadSequence = ++contextLoadSequence.current;
      if (!authUser) {
        clearAuthState();
        return;
      }

      setAuthError('');
      try {
        const [{ data: prof, error: profErr }, { data: roleRows, error: roleErr }] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
          supabase.from('user_roles').select('*').eq('user_id', authUser.id),
        ]);

        if (profErr) throw profErr;
        if (roleErr) throw roleErr;

        if (prof && !prof.is_active) {
          await supabase.auth.signOut();
          if (loadSequence !== contextLoadSequence.current) return;
          clearAuthState();
          setAuthError('Your account has been deactivated by an administrator.');
          return;
        }

        const assignedRoles = (roleRows || []).map((r) => r.role);
        const primary =
          (roleRows || []).find((r) => r.is_primary)?.role || assignedRoles[0] || null;
        const depts = (roleRows || []).map((r) => r.department_id).filter(Boolean);

        // Fetch user's tenant university (or first active university if Platform Super Admin)
        let uniRow = null;
        if (prof?.university_id) {
          const { data: uData } = await supabase
            .from('universities')
            .select('*')
            .eq('id', prof.university_id)
            .maybeSingle();
          uniRow = uData || null;
          if (uniRow && !uniRow.is_active) {
            await supabase.auth.signOut();
            if (loadSequence !== contextLoadSequence.current) return;
            clearAuthState();
            setAuthError('This university portal is currently suspended. Contact Platform Support.');
            return;
          }
        }

        const [stuRes, facRes, parRes] = await Promise.all([
          assignedRoles.includes(ROLES.STUDENT)
            ? supabase
                .from('students')
                .select('*, department:departments(*), course:courses(*), semester:semesters(*)')
                .eq('profile_id', authUser.id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          assignedRoles.some((r) => r === ROLES.FACULTY || r === ROLES.HOD)
            ? supabase
                .from('faculty')
                .select('*, department:departments(*)')
                .eq('profile_id', authUser.id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          assignedRoles.includes(ROLES.PARENT)
            ? supabase.from('parents').select('*').eq('profile_id', authUser.id).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

        if (loadSequence !== contextLoadSequence.current) return;

        setUser(authUser);
        setProfile(prof);
        setRoles(assignedRoles);
        setPrimaryRole(primary);
        setDepartmentIds(depts);
        setUniversity(uniRow);
        if (prof?.university_id) {
          setSelectedUniversityId(prof.university_id);
        }
        setActiveTenantScope({
          isPlatformSuperAdmin: assignedRoles.includes(ROLES.SUPER_ADMIN) && !prof?.university_id,
          activeUniversityId: prof?.university_id || selectedUniversityId || null,
        });
        setRoleEntities({
          student: stuRes?.data || null,
          faculty: facRes?.data || null,
          parent: parRes?.data || null,
        });
      } catch (err) {
        if (loadSequence !== contextLoadSequence.current) return;
        console.error('Failed loading user context:', err);
        setAuthError(err.message || 'Unable to load user profile and permissions.');
      }
    },
    [clearAuthState]
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data: { session: currentSession } }) => {
      if (!mounted) return;
      setSession(currentSession);
      if (currentSession?.user) {
        await loadUserContext(currentSession.user);
      }
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (event === 'SIGNED_OUT' || !nextSession?.user) {
        clearAuthState();
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        await loadUserContext(nextSession.user);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [clearAuthState, loadUserContext]);

  const signIn = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw error;
    if (data?.user) {
      await supabase
        .from('profiles')
        .update({ last_login_at: new Date().toISOString() })
        .eq('id', data.user.id);
      await logAuditEvent({
        action: 'USER_LOGIN',
        tableName: 'profiles',
        recordId: data.user.id,
        newData: { email: data.user.email },
      });
    }
    return data;
  };

  const signOut = async () => {
    if (user?.id) {
      await logAuditEvent({
        action: 'USER_LOGOUT',
        tableName: 'profiles',
        recordId: user.id,
      });
    }
    await supabase.auth.signOut();
    clearAuthState();
  };

  const resetPasswordForEmail = async (email) => {
    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo,
    });
    if (error) throw error;
  };

  const updatePassword = async (newPassword) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    if (user?.id) {
      await logAuditEvent({
        action: 'PASSWORD_CHANGE',
        tableName: 'profiles',
        recordId: user.id,
      });
    }
  };

  const hasRole = useCallback(
    (allowedRoles) => {
      if (!allowedRoles || allowedRoles.length === 0) return true;
      return roles.some((r) => allowedRoles.includes(r));
    },
    [roles]
  );

  const isPlatformSuperAdmin = roles.includes(ROLES.SUPER_ADMIN) && !profile?.university_id;
  const activeUniversityId = profile?.university_id || selectedUniversityId || null;

  useEffect(() => {
    setActiveTenantScope({ isPlatformSuperAdmin, activeUniversityId });
  }, [activeUniversityId, isPlatformSuperAdmin]);

  const refreshProfile = useCallback(async () => {
    if (user) await loadUserContext(user);
  }, [loadUserContext, user]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        roles,
        primaryRole,
        departmentIds,
        university,
        universityId: profile?.university_id || null,
        activeUniversityId,
        setActiveUniversityId: (id) => {
          if (isPlatformSuperAdmin) {
            setActiveTenantScope({ isPlatformSuperAdmin: true, activeUniversityId: id || null });
            setSelectedUniversityId(id || null);
          }
        },
        isPlatformSuperAdmin,
        roleEntities,
        loading,
        authError,
        isAuthenticated: Boolean(session?.user && profile?.is_active !== false),
        hasRole,
        signIn,
        signOut,
        resetPasswordForEmail,
        updatePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
