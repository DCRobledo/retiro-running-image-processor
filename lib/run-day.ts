const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

const RUN_DISTANCE_BY_DAY: Record<number, string> = {
  0: '5k',  // Sunday
  2: '10k', // Tuesday
  4: '7k',  // Thursday
}

export function getRunFolderName(takenAt: Date): string {
  const dayIndex = takenAt.getDay()
  const dayName = DAY_NAMES[dayIndex]
  const distance = RUN_DISTANCE_BY_DAY[dayIndex] ?? 'other'

  const dd = String(takenAt.getDate()).padStart(2, '0')
  const mm = String(takenAt.getMonth() + 1).padStart(2, '0')
  const yyyy = takenAt.getFullYear()

  return `${distance}_${dayName}_${dd}-${mm}-${yyyy}`
}

export const UNKNOWN_DATE_FOLDER = 'unknown_date'
