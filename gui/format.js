"use strict"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function pad2(value) {
  return value < 10 ? `0${value}` : String(value)
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** "Today 14:05", "Yesterday 09:12", "Dec 22, 18:40" or with year when older. */
function formatWhen(ms, now) {
  const stamp = Number(ms)
  if (!Number.isFinite(stamp) || stamp <= 0) return ""
  const date = new Date(stamp)
  const current = new Date(Number.isFinite(Number(now)) ? Number(now) : Date.now())
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  const dayDiff = Math.round((startOfDay(current) - startOfDay(date)) / 86400000)
  if (dayDiff === 0) return `Today ${time}`
  if (dayDiff === 1) return `Yesterday ${time}`
  const monthDay = `${MONTHS[date.getMonth()]} ${date.getDate()}`
  if (date.getFullYear() === current.getFullYear()) return `${monthDay}, ${time}`
  return `${monthDay}, ${date.getFullYear()} ${time}`
}

function formatDateTime(ms) {
  const stamp = Number(ms)
  if (!Number.isFinite(stamp) || stamp <= 0) return ""
  try {
    return new Date(stamp).toLocaleString()
  } catch {
    return new Date(stamp).toISOString()
  }
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

/** Label for the sidebar project-scope toggle: the CURRENT scope and its count. */
function scopeLabel(scope, activeCount, allCount) {
  const showingAll = scope === "all"
  const raw = Number(showingAll ? allCount : activeCount)
  const count = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0
  return `${showingAll ? "All" : "Active"} (${count})`
}

module.exports = { formatWhen, formatDateTime, plural, scopeLabel }
