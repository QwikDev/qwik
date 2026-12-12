if (typeof document !== 'undefined') {
  const register = () => {
    const inspectAttribute = 'data-qwik-inspector';
    const hotKeys = globalThis.__HOTKEYS__;
    const base = globalThis.__BASE__;
    let popup = document.querySelector('#qwik-inspector-info-popup');
    if (!popup) {
      popup = document.createElement('div');
      popup.id = 'qwik-inspector-info-popup';
      popup.setAttribute('aria-hidden', 'true');
      document.body.appendChild(popup);
    }
    popup.textContent = `Click-to-Source: ${hotKeys.join(' + ')}`;
    // eslint-disable-next-line no-console
    console.debug(
      '%c🔍 Qwik Click-To-Source',
      'background: #564CE0; color: white; padding: 2px 3px; border-radius: 2px; font-size: 0.8em;',
      `Hold-press the '${hotKeys.join(' + ')}' key${
        (hotKeys.length > 1 && 's') || ''
      } and click a component to jump directly to the source code in your IDE!`
    );
    window.__qwik_inspector_state = {
      pressedKeys: new Set(),
    };
    const origin = 'http://local.local';
    const body = document.body;
    const overlay = document.createElement('div');
    overlay.id = 'qwik-inspector-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    body.appendChild(overlay);

    const modifierProp = {
      Alt: 'altKey',
      Control: 'ctrlKey',
      Meta: 'metaKey',
      Shift: 'shiftKey',
    };

    function normalizeKey(key) {
      return key ? key.replace(/(Left|Right)$/g, '') : undefined;
    }

    function findContainer(el) {
      if (el && el instanceof Element) {
        return el.closest(`[${inspectAttribute}]`);
      }
      return null;
    }

    document.addEventListener(
      'keydown',
      (event) => {
        window.__qwik_inspector_state.pressedKeys.add(event.code);
        updateOverlay(event);
      },
      { capture: true }
    );

    document.addEventListener(
      'keyup',
      (event) => {
        window.__qwik_inspector_state.pressedKeys.delete(event.code);
        updateOverlay(event);
      },
      { capture: true }
    );

    window.addEventListener(
      'blur',
      () => {
        window.__qwik_inspector_state.pressedKeys.clear();
        updateOverlay();
      },
      { capture: true }
    );

    document.addEventListener(
      'mouseover',
      (event) => {
        const target = findContainer(event.target);
        if (target) {
          window.__qwik_inspector_state.hoveredElement = target;
        } else {
          window.__qwik_inspector_state.hoveredElement = undefined;
        }
        updateOverlay(event);
      },
      { capture: true }
    );

    window.addEventListener(
      'click',
      (event) => {
        if (isActive(event)) {
          const target = findContainer(event.target);
          if (target) {
            window.__qwik_inspector_state.pressedKeys.clear();
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const inspectUrl = target.getAttribute(inspectAttribute);
            if (inspectUrl && inspectUrl !== 'false') {
              body.style.setProperty('cursor', 'progress');
              const match = inspectUrl.match(/^(.*?)(:\d+(:\d+)?)?$/);
              if (match) {
                const [, filePath, location] = match;
                const rawPath = filePath.replace(/\\/g, '/');
                const normalizedPath = /^[a-zA-Z]:\//.test(rawPath)
                  ? `/@fs/${rawPath}`
                  : rawPath.startsWith('/')
                    ? rawPath
                    : `/${rawPath}`;
                const encodedPath = normalizedPath
                  .replace(/%(?![0-9a-fA-F]{2})/g, '%25')
                  .replace(/#/g, '%23')
                  .replace(/\?/g, '%3F');
                fetch(`${base}${encodedPath}?editor${location || ''}`, {
                  method: 'POST',
                  cache: 'no-cache',
                })
                  .catch(() => {})
                  .finally(() => {
                    body.style.removeProperty('cursor');
                  });
              } else {
                body.style.removeProperty('cursor');
              }
            }
          }
        }
      },
      { capture: true }
    );

    window.addEventListener(
      'contextmenu',
      (event) => {
        if (isActive(event)) {
          const target = findContainer(event.target);
          if (target) {
            window.__qwik_inspector_state.pressedKeys.clear();
            event.preventDefault();
          }
        }
      },
      { capture: true }
    );

    function updateOverlay(event) {
      const hoverElement = window.__qwik_inspector_state.hoveredElement;
      if (hoverElement && isActive(event)) {
        const rect = hoverElement.getBoundingClientRect();
        overlay.style.setProperty('height', rect.height + 'px');
        overlay.style.setProperty('width', rect.width + 'px');
        overlay.style.setProperty('top', rect.top + 'px');
        overlay.style.setProperty('left', rect.left + 'px');
        overlay.style.setProperty('visibility', 'visible');
        body.style.setProperty('cursor', 'pointer');
      } else {
        overlay.style.setProperty('height', '0px');
        overlay.style.setProperty('width', '0px');
        overlay.style.setProperty('visibility', 'hidden');
        body.style.removeProperty('cursor');
      }
    }

    function checkKeysArePressed(event) {
      if (!hotKeys.length) {
        return false;
      }
      const activeKeys = Array.from(window.__qwik_inspector_state.pressedKeys, normalizeKey);
      return hotKeys.every((key) => {
        const normalized = normalizeKey(key);
        const prop = normalized && modifierProp[normalized];
        if (prop && event && prop in event) {
          return Boolean(event[prop]);
        }
        return activeKeys.includes(normalized);
      });
    }

    function isActive(event) {
      return checkKeysArePressed(event);
    }
    window.addEventListener('resize', () => updateOverlay());
    document.addEventListener('scroll', () => updateOverlay());
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', register);
  } else {
    register();
  }
}
