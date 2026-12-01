import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, rawSupabase as supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';

const SettingsContext = createContext(null);

const DEFAULT_SETTINGS = {
  college_name: 'CampusCore Multi-University ERP',
  college_short_name: 'CCERP',
  college_address: 'Education City Campus',
  college_email: 'registrar@campuscore.edu',
  college_phone: '+91-0000-000000',
  min_attendance_percentage: 75,
  grading_config: {
    sgpa_formula: 'credit_weighted',
    rounding_mode: 'standard',
    max_atkt_backlogs: 2,
    default_passing_percentage: 40,
    percentage_to_gpa_divisor: 10,
  },
  fee_config: {
    currency: 'INR',
    late_fine_per_day: 50,
    grace_period_days: 5,
    receipt_prefix: 'CC-REC',
  },
};

export function SettingsProvider({ children }) {
  const { activeUniversityId, setActiveUniversityId, isPlatformSuperAdmin } = useAuth();
  const [universities, setUniversities] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [academicYears, setAcademicYears] = useState([]);
  const [currentAcademicYear, setCurrentAcademicYear] = useState(null);
  const [gradingScales, setGradingScales] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    try {
      const { data: uniList } = await supabase
        .from('universities')
        .select('*')
        .is('deleted_at', null)
        .order('name');

      const allUnis = uniList || [];
      setUniversities(allUnis);

      const targetUniId = activeUniversityId || allUnis[0]?.id || null;
      if (!activeUniversityId && isPlatformSuperAdmin && targetUniId) {
        setActiveUniversityId(targetUniId);
      }

      if (!targetUniId) {
        setLoading(false);
        return;
      }

      const [{ data: sys }, { data: years }, { data: scales }] = await Promise.all([
        supabase.from('system_settings').select('*').eq('university_id', targetUniId).maybeSingle(),
        supabase
          .from('academic_years')
          .select('*')
          .eq('university_id', targetUniId)
          .order('start_date', { ascending: false }),
        supabase
          .from('grading_scales')
          .select('*')
          .eq('university_id', targetUniId)
          .order('min_percentage', { ascending: false }),
      ]);

      const activeUni = allUnis.find((u) => u.id === targetUniId);
      if (sys) {
        setSettings({ ...DEFAULT_SETTINGS, ...sys });
      } else if (activeUni) {
        setSettings({
          ...DEFAULT_SETTINGS,
          college_name: activeUni.name,
          college_short_name: activeUni.code,
          college_email: activeUni.email,
          college_address: activeUni.address || DEFAULT_SETTINGS.college_address,
        });
      }

      if (years) {
        setAcademicYears(years);
        setCurrentAcademicYear(years.find((y) => y.is_current) || years[0] || null);
      }
      if (scales) setGradingScales(scales);
    } catch (err) {
      console.warn('Settings load warning:', err?.message);
    } finally {
      setLoading(false);
    }
  }, [activeUniversityId, isPlatformSuperAdmin, setActiveUniversityId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const activeUniversity =
    universities.find((u) => u.id === (activeUniversityId || universities[0]?.id)) || null;

  return (
    <SettingsContext.Provider
      value={{
        universities,
        activeUniversity,
        settings,
        academicYears,
        currentAcademicYear,
        gradingScales,
        loading,
        refreshSettings: loadSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
