(() => {
  const ROOT_ID = '__demo-overlay-root'
  const STYLE_ID = '__demo-overlay-style'

  if (window.__demoOverlay?.remove) {
    window.__demoOverlay.remove()
  }

  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    #${ROOT_ID} {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 2147483647;
      overflow: hidden;
    }
    #${ROOT_ID} .__demo-cursor {
      position: fixed;
      top: 0;
      left: 0;
      width: 24px;
      height: 24px;
      margin: -2px 0 0 -2px;
      opacity: 0;
      transform: translate3d(-40px, -40px, 0);
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 120ms ease;
      filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35));
      will-change: transform;
    }
    #${ROOT_ID} .__demo-pulse {
      position: fixed;
      width: 36px;
      height: 36px;
      margin: -18px 0 0 -18px;
      border-radius: 999px;
      border: 2.5px solid #ff5c35;
      background: rgba(255, 92, 53, 0.16);
      transform: scale(0.35);
      opacity: 0.95;
      animation: __demo-pulse-ring 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes __demo-pulse-ring {
      to {
        transform: scale(1.65);
        opacity: 0;
      }
    }
    #${ROOT_ID} .__demo-caption {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translateX(-50%);
      max-width: 80vw;
      padding: 8px 16px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.9);
      color: #f8fafc;
      font: 600 14px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
      opacity: 0;
      transition: opacity 160ms ease;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `
  document.documentElement.appendChild(style)

  const root = document.createElement('div')
  root.id = ROOT_ID

  const cursor = document.createElement('div')
  cursor.className = '__demo-cursor'
  cursor.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M5.5 3.2L19 12.2L12.6 13.7L9.3 19.6L5.5 3.2Z" fill="#111827" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
  </svg>`
  root.appendChild(cursor)

  const captionEl = document.createElement('div')
  captionEl.className = '__demo-caption'
  root.appendChild(captionEl)

  document.documentElement.appendChild(root)

  const moveTo = (x, y) => {
    if (typeof x !== 'number' || typeof y !== 'number') return
    cursor.style.opacity = '1'
    cursor.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
  }

  const pulse = (x, y) => {
    if (typeof x !== 'number' || typeof y !== 'number') return
    const ring = document.createElement('div')
    ring.className = '__demo-pulse'
    ring.style.left = `${Math.round(x)}px`
    ring.style.top = `${Math.round(y)}px`
    root.appendChild(ring)
    setTimeout(() => ring.remove(), 460)
  }

  const caption = (text) => {
    if (!text) {
      captionEl.style.opacity = '0'
      captionEl.textContent = ''
      return
    }
    captionEl.textContent = String(text)
    captionEl.style.opacity = '1'
  }

  const onPointerMove = (e) => moveTo(e.clientX, e.clientY)
  const onPointerDown = (e) => {
    moveTo(e.clientX, e.clientY)
    pulse(e.clientX, e.clientY)
  }

  window.addEventListener('pointermove', onPointerMove, true)
  window.addEventListener('pointerdown', onPointerDown, true)

  const remove = () => {
    window.removeEventListener('pointermove', onPointerMove, true)
    window.removeEventListener('pointerdown', onPointerDown, true)
    root.remove()
    style.remove()
    delete window.__demoOverlay
  }

  window.__demoOverlay = { moveTo, pulse, caption, remove }
  return true
})()
