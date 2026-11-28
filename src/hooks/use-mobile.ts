import * as React from "react"

const MOBILE_BREAKPOINT = 768

function subscribeMediaQuery(onChange: () => void) {
  const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

function getMediaQuerySnapshot() {
  return window.innerWidth < MOBILE_BREAKPOINT
}

function getMediaQueryServerSnapshot() {
  return false
}

export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribeMediaQuery,
    getMediaQuerySnapshot,
    getMediaQueryServerSnapshot
  )
}
