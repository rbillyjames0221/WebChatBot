
/**
 * WebChatBot embedded widget loader.
 * Install: <script src="https://YOUR_HOST/widget.js" data-bot-id="BOT_UUID" defer></script>
 * No external runtime dependencies. All chat content is isolated in a service-origin iframe.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var botId = script && script.getAttribute('data-bot-id');
  if (!script || !botId || !/^[0-9a-f-]{36}$/i.test(botId)) {
    console.error('WebChatBot: data-bot-id must contain a bot UUID.');
    return;
  }
  var base = new URL(script.src).origin;
  var open = false;
  var frame = document.createElement('iframe');
  frame.title = 'Chat with support';
  frame.src = base + '/widget.html?bot=' + encodeURIComponent(botId);
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.style.cssText = 'position:fixed;right:22px;bottom:88px;width:390px;max-width:calc(100vw - 24px);height:610px;max-height:calc(100dvh - 110px);border:0;border-radius:16px;background:#fff;box-shadow:0 16px 60px rgba(10,30,24,.25);display:none;z-index:2147483000;';
  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.setAttribute('aria-label', 'Open support chat');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.textContent = script.getAttribute('data-label') || 'Chat with us';
  toggle.style.cssText = 'position:fixed;right:22px;bottom:20px;border:0;border-radius:999px;background:#205b4c;color:#fff;min-height:52px;padding:0 21px;font:700 14px system-ui,sans-serif;letter-spacing:.01em;box-shadow:0 5px 25px rgba(10,30,24,.23);cursor:pointer;z-index:2147483001;';
  toggle.addEventListener('focus', function () { toggle.style.outline = '3px solid #e3a085'; });
  toggle.addEventListener('blur', function () { toggle.style.outline = 'none'; });
  function sizing() {
    var mobile = window.matchMedia('(max-width: 560px)').matches;
    frame.style.width = mobile ? '100vw' : '390px';
    frame.style.height = mobile ? '100dvh' : '610px';
    frame.style.maxHeight = mobile ? '100dvh' : 'calc(100dvh - 110px)';
    frame.style.maxWidth = mobile ? '100vw' : 'calc(100vw - 24px)';
    frame.style.right = mobile ? '0' : '22px';
    frame.style.bottom = mobile ? '0' : '88px';
    frame.style.borderRadius = mobile ? '0' : '16px';
    toggle.style.display = open && mobile ? 'none' : 'block';
  }
  function setOpen(value) {
    open = Boolean(value);
    frame.style.display = open ? 'block' : 'none';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close support chat' : 'Open support chat');
    toggle.textContent = open ? 'Close chat' : (script.getAttribute('data-label') || 'Chat with us');
    sizing();
    if (open) frame.contentWindow && frame.contentWindow.postMessage({ type: 'webchatbot:focus' }, base);
    else toggle.focus();
  }
  toggle.addEventListener('click', function () { setOpen(!open); });
  frame.addEventListener('load', function () {
    if (frame.contentWindow) frame.contentWindow.postMessage({ type: 'webchatbot:parent' }, base);
  });
  window.addEventListener('message', function (event) {
    if (event.source !== frame.contentWindow || event.origin !== base) return;
    if (event.data && event.data.type === 'webchatbot:close') setOpen(false);
    if (event.data && event.data.type === 'webchatbot:theme' && /^#[0-9a-f]{6}$/i.test(event.data.accent))
      toggle.style.background = event.data.accent;
  });
  window.addEventListener('resize', sizing);
  document.body.appendChild(frame);
  document.body.appendChild(toggle);
  sizing();
})();
