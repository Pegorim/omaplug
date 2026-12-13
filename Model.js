// Every display string goes through the plugin's own catalogs (i18n/en.json,
// i18n/ru.json, …). The `strings` argument is a Commons.Translations object;
// when it is missing (the Node model tests) the English fallback is returned,
// mirroring en.json.
function tr(strings, key, fallback) {
  return strings && typeof strings.t === "function" ? strings.t(key, fallback) : fallback
}

function trn(strings, key, count, one, other) {
  var fallback = count === 1 ? one : other
  return strings && typeof strings.tn === "function" ? strings.tn(key, count, fallback) : fallback
}

function fill(template, first, second) {
  var text = String(template).replace("%1", first === undefined ? "" : first)
  return second === undefined ? text : text.replace("%2", second)
}

// Short fixed phrases that arrive as data from the Python helpers (update
// states, removal reasons, marketplace statuses, package origins). A phrase
// with no catalog entry stays as it came.
function dataText(strings, value) {
  if (!value) return value || ""
  var text = String(value)
  var prefix = "Required by: "
  if (text.indexOf(prefix) === 0) return fill(tr(strings, "data.required-by", "Required by: %1"), text.slice(prefix.length))
  var slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  return tr(strings, "data." + slug, text)
}

function matches(item, query) {
  return JSON.stringify(item).toLowerCase().indexOf(query.trim().toLowerCase()) !== -1
}

function rows(snapshot, tab, filter, query) {
  var items = snapshot[tab] || []
  return items.filter(function(item) {
    if (!matches(item, query)) return false
    if (tab === "packages") {
      if (filter === "Updates") return !!item.update
      if (filter === "Explicit") return item.explicit
      if (filter === "Dependencies") return !item.explicit
      if (filter === "Foreign") return item.origin === "Foreign"
    } else if (tab === "plugins") {
      if (filter === "Updates") return item.update && item.update.state === "available"
      if ((filter === "Enabled" || filter === "On")) return item.enabled
      if ((filter === "Disabled" || filter === "Off")) return !item.enabled
      if ((filter === "User" || filter === "Yours")) return !item.firstParty
    } else if (tab === "discover") {
      if (filter === "Installable") return item.installable && !item.installed
      if (filter === "Installed") return item.installed
      if (filter === "Verified") return item.verification === "Snapshot verified"
    } else if (filter !== "All") return item.kind === filter.toLowerCase()
    return true
  })
}

function date(timestamp, strings, localeName) {
  var locale = localeName ? Qt.locale(localeName) : Qt.locale()
  return timestamp ? new Date(timestamp * 1000).toLocaleString(locale, "dd MMM yyyy, HH:mm")
    : tr(strings, "model.notCheckedDate", "Not yet checked")
}

var MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }

// pacman writes its install date in the C format ("Sun Dec 6 14:30:36 2026")
// whatever the language; read it into a Date so it can be shown in the
// shell's locale. Anything else is left as it came.
function formatDataDate(raw, localeName) {
  var match = /^\w{3} (\w{3}) +(\d{1,2}) (\d{1,2}):(\d{2}):(\d{2}) (\d{4})$/.exec(String(raw || ""))
  if (!match || MONTHS[match[1]] === undefined) return raw
  var when = new Date(Number(match[6]), MONTHS[match[1]], Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]))
  var locale = localeName ? Qt.locale(localeName) : Qt.locale()
  return when.toLocaleString(locale, "dd MMM yyyy, HH:mm")
}

function changeText(change, strings) {
  var versions = change.old && change.new ? change.old + " → " + change.new : change.new || change.old || ""
  var action = tr(strings, "model.action." + String(change.action || "").trim().toLowerCase().replace(/\s+/g, ""), change.action)
  return change.name + " · " + action + (versions ? "\n" + versions : "")
}

function discover(catalog, installed) {
  var ids = {}
  installed.forEach(function(item) { ids[item.id] = true })
  return (catalog.plugins || []).map(function(item) {
    return Object.assign({}, item, { installed: Object.prototype.hasOwnProperty.call(ids, item.id) })
  })
}

function subtitle(item, tab, strings, localeName) {
  if (tab === "discover") return item.description || (item.category + " · " + item.author)
  if (tab === "packages") return item.description
  if (tab === "plugins") return item.description || ((item.firstParty ? tr(strings, "model.bundled", "Bundled") : tr(strings, "model.userInstalled", "User installed")) + " · " + (item.kinds || []).join(", "))
  return date(item.at, strings, localeName) + (item.kind === "plugins" ? " · " + tr(strings, "model.detected", "Detected")
    : item.complete ? " · " + tr(strings, "model.completed", "Completed") : " · " + tr(strings, "model.completionUnconfirmed", "Completion unconfirmed"))
}

function details(item, tab, strings, localeName) {
  if (tab === "discover") return item.description + "\n\n" + item.author + " · " + item.category + " · " + item.version
    + "\n" + item.repo + "\n" + dataText(strings, item.verification)
    + (item.installNote ? "\n\n" + item.installNote : "")
  if (tab === "packages") return item.description + "\n\n" + item.version + " · " + item.architecture
    + "\n" + dataText(strings, item.origin) + " · " + (item.explicit ? tr(strings, "model.explicit", "Explicitly installed") : tr(strings, "model.dependency", "Dependency"))
    + "\n" + fill(tr(strings, "model.installedSize", "Installed size: %1"), item.size)
    + "\n" + fill(tr(strings, "model.lastInstalled", "Last installed: %1"), formatDataDate(item.installedAt, localeName))
    + (item.origin === "Foreign" ? "\n" + tr(strings, "model.foreignNote", "Foreign packages may come from AUR or a local package file.") : "")
  if (tab === "plugins") return (item.description || item.name) + "\n\n" + item.id
    + "\n" + fill(tr(strings, "model.version", "Version: %1"), item.version)
    + (item.revision ? "\n" + fill(tr(strings, "model.revision", "Revision: %1"), item.revision.slice(0, 12)) : "")
    + "\n" + (item.enabled ? tr(strings, "model.enabled", "Enabled") : tr(strings, "model.disabled", "Disabled"))
    + " · " + (item.firstParty ? tr(strings, "model.bundled", "Bundled") : tr(strings, "model.userInstalled", "User installed"))
    + "\n" + item.path + "\n" + tr(strings, "model.installationDate", "Installation date: unknown")
  return (item.changes || []).map(function(change) { return changeText(change, strings) }).join("\n\n")
}

function installedPlugins(items, strings) {
  return items.map(function(item) {
    return Object.assign({}, item, {group: item.firstParty ? tr(strings, "model.groupIncluded", "Included with Omarchy") : tr(strings, "model.groupYours", "Your plugins")})
  }).sort(function(a, b) {
    return Number(!!a.firstParty) - Number(!!b.firstParty) || a.name.localeCompare(b.name)
  })
}
function toggleBlock(item, strings) {
  if (item.id === "mateus.omaplug") return tr(strings, "model.omaplugStaysOn", "Omaplug stays on while you manage plugins")
  if (item.canDisable !== true || (item.kinds || []).indexOf("bar") !== -1) return tr(strings, "model.requiredByShell", "Required by the shell")
  return ""
}

function withUpdates(items, updates, tab) {
  var map = {}
  var groups = tab === "packages" ? [updates.repositories, updates.aur] : [updates.plugins]
  groups.forEach(function(group) {
    if (!group) return
    var data = group.state === "ok" ? group : group.lastSuccess
    if (!data) return
    var stale = group.state !== "ok" || Date.now() / 1000 - data.checkedAt >= 900
    ;(data.items || []).forEach(function(item) { map[item.id] = Object.assign({}, item, {stale: stale}) })
  })
  return items.map(function(item) { return Object.assign({}, item, {update: map[item.id] || null}) })
}
function updateSummary(group, noun, now, strings) {
  var label = tr(strings, "updates.label." + String(noun).toLowerCase(), noun)
  if (!group) return fill(tr(strings, "updates.summaryUnchecked", "%1: Not checked"), label)
  if (group.state !== "ok") return fill(tr(strings, "updates.summaryFailed", "%1: Check failed"), label)
  var count = (group.items || []).length
  var text = count
    ? fill(trn(strings, "updates.summaryCount", count, "%1: %2 update", "%1: %2 updates"), label, count)
    : fill(tr(strings, "updates.summaryNone", "%1: Up to date"), label)
  return text + ((now || Date.now() / 1000) - group.checkedAt >= 900 ? tr(strings, "updates.summaryStale", " (stale)") : "")
}

function updateDetails(updates, strings, localeName) {
  return ["repositories", "aur", "omarchy", "plugins"].map(function(key) {
    var g = updates[key]
    var label = tr(strings, "updates.source." + key, key)
    if (!g) return label + ": " + tr(strings, "updates.notChecked", "Not checked")
    var last = g.state === "ok" ? g.checkedAt : g.lastSuccess && g.lastSuccess.checkedAt
    return label + ": " + (dataText(strings, g.note) || g.error || tr(strings, "updates.checked", "Checked")) + " · " + fill(tr(strings, "updates.lastSuccess", "Last success: %1"), date(last, strings, localeName))
  }).join("\n")
}
