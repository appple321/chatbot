(function () {
    "use strict";

    var SEARCH_STATUSES = [
        "Thinking...",
        "Searching Mechi Multiple Campus guide...",
        "Checking programme and eligibility details...",
        "Preparing response..."
    ];

    function getCsrfToken() {
        var input = document.querySelector('input[name="csrfmiddlewaretoken"]');
        if (input && input.value) return input.value;
        var match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
        return match ? decodeURIComponent(match[1]) : "";
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function linkifyEscaped(text) {
        var escaped = escapeHtml(text);
        return escaped.replace(
            /(https?:\/\/[^\s<)]+)/g,
            '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
        );
    }

    function formatAllExistingMessages() {
        document.querySelectorAll(".msg-row.assistant .msg-bubble[data-raw='true']").forEach(function (el) {
            var rawText = el.textContent || "";
            el.innerHTML = '<div class="msg-sender">MIRA</div>' + linkifyEscaped(rawText);
            el.removeAttribute("data-raw");
        });
    }

    function initMobileHeaderNav() {
        var toggle = document.getElementById("mobile-nav-toggle");
        var nav = document.getElementById("main-nav");
        if (!toggle || !nav) return;

        toggle.addEventListener("click", function () {
            var isOpen = nav.classList.toggle("open");
            toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
        });
    }

    function initChat() {
        var root = document.getElementById("chat-app");
        if (!root) return;

        var apiUrl = root.dataset.apiUrl;
        var sessionInput = document.getElementById("session-id-input");
        var messagesEl = document.getElementById("chat-messages");
        var form = document.getElementById("chat-form");
        var input = document.getElementById("chat-input");
        var sendBtn = document.getElementById("chat-send-btn");
        var sessionTitleEl = document.getElementById("active-session-title");
        var welcomeBox = document.getElementById("welcome-box");

        // Mobile sidebar drawer controls
        var sidebar = document.getElementById("chat-sidebar");
        var backdrop = document.getElementById("sidebar-backdrop");
        var openDrawerBtn = document.getElementById("open-drawer-btn");
        var closeDrawerBtn = document.getElementById("close-drawer-btn");

        function openDrawer() {
            if (sidebar) sidebar.classList.add("open");
            if (backdrop) backdrop.classList.add("open");
        }

        function closeDrawer() {
            if (sidebar) sidebar.classList.remove("open");
            if (backdrop) backdrop.classList.remove("open");
        }

        if (openDrawerBtn) openDrawerBtn.addEventListener("click", openDrawer);
        if (closeDrawerBtn) closeDrawerBtn.addEventListener("click", closeDrawer);
        if (backdrop) backdrop.addEventListener("click", closeDrawer);

        var isSending = false;

        function scrollToBottom() {
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }

        function autoResize() {
            input.style.height = "auto";
            input.style.height = Math.min(input.scrollHeight, 130) + "px";
        }

        function appendUserMessage(content, timeText) {
            if (welcomeBox) welcomeBox.remove();
            var row = document.createElement("div");
            row.className = "msg-row user";
            row.innerHTML =
                '<div class="msg-bubble"><div class="msg-sender">You</div>' + escapeHtml(content) + "</div>" +
                '<div class="msg-meta"><span>' + escapeHtml(timeText || "") + "</span></div>";
            messagesEl.appendChild(row);
            scrollToBottom();
        }

        function startThinkingIndicator() {
            var row = document.createElement("div");
            row.className = "msg-row assistant";
            row.id = "loading-bubble";
            row.innerHTML =
                '<div class="thinking-bubble">' +
                '<span class="thinking-dots"><span></span><span></span><span></span></span>' +
                '<span id="thinking-status-text">' + SEARCH_STATUSES[0] + "</span>" +
                "</div>";
            messagesEl.appendChild(row);
            scrollToBottom();

            var idx = 0;
            var timer = window.setInterval(function () {
                idx = (idx + 1) % SEARCH_STATUSES.length;
                var label = document.getElementById("thinking-status-text");
                if (label) label.textContent = SEARCH_STATUSES[idx];
            }, 650);

            return function stopThinking() {
                window.clearInterval(timer);
                var el = document.getElementById("loading-bubble");
                if (el) el.remove();
            };
        }

        function appendAssistantMessage(msg, suggestions) {
            var row = document.createElement("div");
            row.className = "msg-row assistant";

            var tagClass = msg.is_matched ? "source-tag" : "source-tag unmatched";
            var confText = msg.is_matched && msg.confidence ? " (" + Math.round(msg.confidence * 100) + "% match)" : "";

            var suggestionsHtml = "";
            if (Array.isArray(suggestions) && suggestions.length > 0) {
                suggestionsHtml = '<div class="followup-wrap">';
                suggestions.forEach(function (q) {
                    suggestionsHtml +=
                        '<button type="button" class="chip" data-prompt="' + escapeHtml(q) + '">' +
                        escapeHtml(q) +
                        "</button>";
                });
                suggestionsHtml += "</div>";
            }

            row.innerHTML =
                '<div class="msg-bubble"><div class="msg-sender">MIRA</div>' + linkifyEscaped(msg.content) + "</div>" +
                '<div class="msg-meta">' +
                '<span class="' + tagClass + '">Source: ' + escapeHtml(msg.source_section || "Campus Guide") + confText + "</span>" +
                "<span>" + escapeHtml(msg.created_at || "") + "</span>" +
                "</div>" +
                suggestionsHtml;

            messagesEl.appendChild(row);
            scrollToBottom();
        }

        async function sendPrompt(text) {
            var clean = (text || "").trim();
            if (!clean || isSending) return;

            closeDrawer();
            isSending = true;
            sendBtn.disabled = true;
            input.value = "";
            autoResize();

            var now = new Date();
            var hhmm = now.toTimeString().slice(0, 5);
            appendUserMessage(clean, hhmm);

            var stopThinking = startThinkingIndicator();
            // Realistic 1.0 - 3.0 second response delay (1200ms - 2800ms)
            var targetDelayMs = 1200 + Math.floor(Math.random() * 1600);
            var startedAt = Date.now();

            try {
                var resp = await fetch(apiUrl, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-CSRFToken": getCsrfToken(),
                    },
                    body: JSON.stringify({
                        message: clean,
                        session_id: sessionInput.value || null,
                    }),
                });
                var data = await resp.json();

                var elapsed = Date.now() - startedAt;
                if (elapsed < targetDelayMs) {
                    await new Promise(function (resolve) {
                        window.setTimeout(resolve, targetDelayMs - elapsed);
                    });
                }

                stopThinking();

                if (!resp.ok) {
                    appendAssistantMessage(
                        {
                            content: data.error || "Unable to send your message right now.",
                            source_section: "Error",
                            confidence: 0,
                            is_matched: false,
                            created_at: hhmm,
                        },
                        []
                    );
                } else {
                    if (data.session_id) {
                        sessionInput.value = data.session_id;
                        if (window.history && window.history.replaceState) {
                            window.history.replaceState(null, "", "/?session=" + data.session_id);
                        }
                    }
                    if (data.session_title && sessionTitleEl) {
                        sessionTitleEl.textContent = data.session_title;
                    }
                    appendAssistantMessage(data.assistant_message, data.suggestions);
                }
            } catch (err) {
                var elapsedErr = Date.now() - startedAt;
                if (elapsedErr < 1000) {
                    await new Promise(function (resolve) {
                        window.setTimeout(resolve, 1000 - elapsedErr);
                    });
                }
                stopThinking();
                appendAssistantMessage(
                    {
                        content: "A connection error occurred while contacting MIRA. Please try again.",
                        source_section: "Network Error",
                        confidence: 0,
                        is_matched: false,
                        created_at: hhmm,
                    },
                    []
                );
            } finally {
                isSending = false;
                sendBtn.disabled = false;
                input.focus();
            }
        }

        form.addEventListener("submit", function (e) {
            e.preventDefault();
            sendPrompt(input.value);
        });

        input.addEventListener("input", autoResize);
        input.addEventListener("keydown", function (e) {
            if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendPrompt(input.value);
            }
        });

        document.addEventListener("click", function (e) {
            var btn = e.target.closest("[data-prompt]");
            if (btn) {
                e.preventDefault();
                sendPrompt(btn.getAttribute("data-prompt"));
            }
        });

        formatAllExistingMessages();
        scrollToBottom();

        var urlParams = new URLSearchParams(window.location.search);
        var autoAsk = urlParams.get("ask");
        if (autoAsk) {
            urlParams.delete("ask");
            var qs = urlParams.toString();
            var cleanUrl = window.location.pathname + (qs ? "?" + qs : "");
            if (window.history && window.history.replaceState) {
                window.history.replaceState(null, "", cleanUrl);
            }
            sendPrompt(autoAsk);
        }
    }

    function initKnowledgeEditorStats() {
        var editor = document.getElementById("knowledge-editor");
        var statsEl = document.getElementById("live-editor-stats");
        if (!editor || !statsEl) return;

        function update() {
            var val = editor.value || "";
            var chars = val.length;
            var lines = val ? val.split(/\r\n|\r|\n/).length : 0;
            statsEl.textContent = lines + " lines, " + chars.toLocaleString() + " characters";
        }
        editor.addEventListener("input", update);
        update();
    }

    document.addEventListener("DOMContentLoaded", function () {
        initMobileHeaderNav();
        initChat();
        initKnowledgeEditorStats();
    });
})();
