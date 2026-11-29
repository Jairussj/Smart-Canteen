/**
 * Parse a time string such as "08:00 AM", "7:30 PM", "08.00 AM", or "19:30"
 * into minutes since midnight (0..1439). Returns null if invalid.
 */
function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const cleaned = timeStr.trim().toUpperCase().replace(/\./g, ':');
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3];

  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (period) {
    if (hours < 1 || hours > 12) return null;
    if (period === 'AM') {
      hours = hours === 12 ? 0 : hours;
    } else {
      hours = hours === 12 ? 12 : hours + 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return hours * 60 + minutes;
}

/**
 * Get current minutes since midnight in IST (Asia/Kolkata).
 */
function getCurrentISTMinutes() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit'
  }).formatToParts(new Date());

  const hh = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10) % 24;
  const mm = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
  return hh * 60 + mm;
}

/**
 * Evaluate whether the canteen is open right now based on manual status
 * AND configured opening/closing times.
 */
function evaluateCanteenOpen(settings = {}) {
  const manualStatus = (settings.canteen_status || 'OPEN').toUpperCase();
  const openingTime = settings.canteen_opening_time || '08:00 AM';
  const closingTime = settings.canteen_closing_time || '07:30 PM';

  if (manualStatus === 'CLOSED') {
    return {
      isOpen: false,
      effectiveStatus: 'CLOSED',
      manualStatus,
      openingTime,
      closingTime,
      closedReason: 'The canteen is currently closed for orders.'
    };
  }

  const openMins = parseTimeToMinutes(openingTime);
  const closeMins = parseTimeToMinutes(closingTime);

  if (openMins !== null && closeMins !== null) {
    const nowMins = getCurrentISTMinutes();
    const withinHours =
      openMins <= closeMins
        ? nowMins >= openMins && nowMins <= closeMins
        : nowMins >= openMins || nowMins <= closeMins;

    if (!withinHours) {
      return {
        isOpen: false,
        effectiveStatus: 'CLOSED',
        manualStatus,
        openingTime,
        closingTime,
        closedReason: `The canteen only accepts orders between ${openingTime} and ${closingTime}.`
      };
    }
  }

  return {
    isOpen: true,
    effectiveStatus: 'OPEN',
    manualStatus,
    openingTime,
    closingTime,
    closedReason: ''
  };
}

module.exports = {
  parseTimeToMinutes,
  getCurrentISTMinutes,
  evaluateCanteenOpen
};
