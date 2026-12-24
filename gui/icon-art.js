"use strict"

const data = require("./icon-data.js")

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
const SAFE_COLOR = /^#[0-9a-fA-F]{6}$/

function toBase64(input) {
  let output = ""
  for (let index = 0; index < input.length; index += 3) {
    const a = input.charCodeAt(index)
    const b = index + 1 < input.length ? input.charCodeAt(index + 1) : 0
    const c = index + 2 < input.length ? input.charCodeAt(index + 2) : 0
    const triplet = (a << 16) | (b << 8) | c
    output += BASE64[(triplet >> 18) & 63]
    output += BASE64[(triplet >> 12) & 63]
    output += index + 1 < input.length ? BASE64[(triplet >> 6) & 63] : "="
    output += index + 2 < input.length ? BASE64[triplet & 63] : "="
  }
  return output
}

function iconNames() {
  return Object.keys(data.icons).sort()
}

function iconBody(name) {
  return data.icons[name] || data.icons["layout-grid"] || ""
}

/** A 64x64 project icon: coloured rounded tile with the white outline glyph inside. */
function badgeSvg(name, color) {
  const fill = SAFE_COLOR.test(color || "") ? color : "#6366f1"
  const body = iconBody(name)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">' +
    `<rect width="64" height="64" rx="14" fill="${fill}"/>` +
    '<g transform="translate(16 16) scale(1.33333)" fill="none" stroke="#ffffff" stroke-width="1.9" ' +
    `stroke-linecap="round" stroke-linejoin="round">${body}</g>` +
    "</svg>"
  )
}

/** A data URL accepted by Project.Icon.override. */
function badgeDataUrl(name, color) {
  return `data:image/svg+xml;base64,${toBase64(badgeSvg(name, color))}`
}

module.exports = { iconNames, iconBody, badgeSvg, badgeDataUrl, toBase64 }
