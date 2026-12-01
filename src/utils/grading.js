/**
 * Configurable Grading & SGPA/CGPA Computation Engine
 * Uses grading_scales and grading_config loaded from Supabase (`grading_scales` + `system_settings`).
 * Never hardcodes one universal university grading formula.
 */

export function resolveGradeFromScales(percentage, scales = [], config = {}) {
  const pct = Number(percentage ?? 0);
  const roundingMode = config?.rounding_mode || 'standard'; // 'standard' | 'ceil' | 'floor' | 'none'
  let normalizedPct = pct;

  if (roundingMode === 'ceil') normalizedPct = Math.ceil(pct);
  else if (roundingMode === 'floor') normalizedPct = Math.floor(pct);
  else if (roundingMode === 'standard') normalizedPct = Math.round(pct * 100) / 100;

  const sorted = [...scales].sort((a, b) => Number(b.min_percentage) - Number(a.min_percentage));
  const match = sorted.find(
    (s) => normalizedPct >= Number(s.min_percentage) && normalizedPct <= Number(s.max_percentage)
  );

  if (match) {
    return {
      gradeLetter: match.grade_letter,
      gradePoint: Number(match.grade_point),
      isPass: Boolean(match.is_pass),
      description: match.description || '',
    };
  }

  return {
    gradeLetter: 'F',
    gradePoint: 0,
    isPass: false,
    description: 'Below passing threshold',
  };
}

/**
 * Computes SGPA from subject results according to college grading_config:
 * - credit_weighted (default): sum(credits * grade_point) / sum(credits)
 * - simple_average: average(grade_point)
 * - percentage_divisor: (percentage / divisor) capped at max_gpa (e.g., 9.5 or 10)
 */
export function computeSemesterResult({
  subjectEntries = [],
  scales = [],
  gradingConfig = {},
  priorCredits = 0,
  priorQualityPoints = 0,
}) {
  const formula = gradingConfig?.sgpa_formula || 'credit_weighted';
  const maxAtktAllowed = Number(gradingConfig?.max_atkt_backlogs ?? 2);
  const passingPercentage = Number(gradingConfig?.default_passing_percentage ?? 40);
  const percentageDivisor = Number(gradingConfig?.percentage_to_gpa_divisor ?? 10);

  let totalObtained = 0;
  let totalMax = 0;
  let totalCredits = 0;
  let qualityPoints = 0;
  let gradePointSum = 0;
  let backlogCount = 0;

  const evaluatedSubjects = subjectEntries.map((item) => {
    const obtained = item.is_absent ? 0 : Number(item.total_marks ?? 0);
    const maxMarks = Math.max(1, Number(item.max_marks ?? 100));
    const credits = Number(item.credits ?? 1);
    const subjPassMarks = Number(item.passing_marks ?? (maxMarks * passingPercentage) / 100);
    const pct = (obtained / maxMarks) * 100;

    const gradeInfo = resolveGradeFromScales(pct, scales, gradingConfig);
    const passedSubject = !item.is_absent && obtained >= subjPassMarks && gradeInfo.isPass;

    if (!passedSubject) {
      backlogCount += 1;
    }

    totalObtained += obtained;
    totalMax += maxMarks;
    totalCredits += credits;
    qualityPoints += credits * gradeInfo.gradePoint;
    gradePointSum += gradeInfo.gradePoint;

    return {
      ...item,
      percentage: Number(pct.toFixed(2)),
      gradeLetter: passedSubject ? gradeInfo.gradeLetter : 'F',
      gradePoint: passedSubject ? gradeInfo.gradePoint : 0,
      isPass: passedSubject,
    };
  });

  const overallPercentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;

  let sgpa = 0;
  if (formula === 'simple_average' && evaluatedSubjects.length > 0) {
    sgpa = Number((gradePointSum / evaluatedSubjects.length).toFixed(2));
  } else if (formula === 'percentage_divisor') {
    sgpa = Number((overallPercentage / (percentageDivisor || 10)).toFixed(2));
  } else if (totalCredits > 0) {
    sgpa = Number((qualityPoints / totalCredits).toFixed(2));
  }

  const cumulativeCredits = Number(priorCredits) + totalCredits;
  const cumulativeQualityPoints = Number(priorQualityPoints) + qualityPoints;
  const cgpa =
    cumulativeCredits > 0 ? Number((cumulativeQualityPoints / cumulativeCredits).toFixed(2)) : sgpa;

  const overallGrade = resolveGradeFromScales(overallPercentage, scales, gradingConfig);

  let status = 'pass';
  if (backlogCount > 0 && backlogCount <= maxAtktAllowed) {
    status = 'atkt';
  } else if (backlogCount > maxAtktAllowed) {
    status = 'fail';
  }

  return {
    evaluatedSubjects,
    totalObtained: Number(totalObtained.toFixed(2)),
    totalMax: Number(totalMax.toFixed(2)),
    percentage: overallPercentage,
    sgpa,
    cgpa,
    grade: status === 'pass' ? overallGrade.gradeLetter : status === 'atkt' ? 'ATKT' : 'F',
    backlogCount,
    status,
    totalCredits,
    qualityPoints: Number(qualityPoints.toFixed(2)),
  };
}
