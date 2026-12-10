/**
 * PayLink — frontend logic
 *
 * Builds real PayPal checkout links that send payment to the account
 * entered in the form (PayPal email, or a PayPal.Me username).
 *
 * No PayPal credentials are stored in this file and no card data is
 * collected here. PayPal handles the actual checkout.
 */
(function () {
  "use strict";

  /* ---------------- Storage keys ---------------- */
  var HISTORY_KEY = "paylink.history.v1";
  var ACCOUNT_KEY = "paylink.account.v1";
  var MAX_HISTORY = 20;

  /* ---------------- Element references ---------------- */
  var header = document.getElementById("site-header");
  var menuToggle = document.getElementById("menu-toggle");
  var nav = document.getElementById("primary-nav");

  var form = document.getElementById("link-form");
  var fields = {
    invoice: document.getElementById("invoice-number"),
    client: document.getElementById("client-name"),
    email: document.getElementById("client-email"),
    amount: document.getElementById("amount"),
    currency: document.getElementById("currency"),
    description: document.getElementById("description"),
    due: document.getElementById("due-date"),
    memo: document.getElementById("memo"),
    account: document.getElementById("paypal-account")
  };

  var preview = {
    invoice: document.getElementById("preview-invoice"),
    client: document.getElementById("preview-client"),
    email: document.getElementById("preview-email"),
    due: document.getElementById("preview-due"),
    description: document.getElementById("preview-description"),
    amount: document.getElementById("preview-amount"),
    link: document.getElementById("preview-link-text")
  };

  var resultPanel = document.getElementById("payment-link-result");
  var resultSummary = document.getElementById("result-summary");
  var resultAnchor = document.getElementById("payment-link-anchor");
  var resultNote = document.getElementById("payment-link-note");
  var openBtn = document.getElementById("open-payment-link-btn");
  var copyBtn = document.getElementById("copy-payment-link-btn");
  var shareBtn = document.getElementById("share-payment-link-btn");
  var downloadBtn = document.getElementById("download-payment-link-btn");

  var historyList = document.getElementById("history-list");
  var historyEmpty = document.getElementById("history-empty");
  var clearHistoryBtn = document.getElementById("clear-history-btn");

  var toastEl = document.getElementById("toast");
  var yearEl = document.getElementById("year");

  // Maps form field keys to the DOM error slot ids used in the markup.
  var ERROR_SLOTS = {
    invoice: "invoice-number",
    client: "client-name",
    email: "client-email",
    amount: "amount",
    description: "description",
    due: "due-date",
    memo: "memo",
    account: "paypal-account"
  };

  var lastLink = null;

  /* ---------------- Helpers ---------------- */
  var CURRENCY_SYMBOLS = {
    USD: "$",
    EUR: "€",
    GBP: "£",
    CAD: "$",
    AUD: "$",
    KES: "KSh ",
    NGN: "₦",
    ZAR: "R"
  };

  function formatMoney(amount, currency) {
    var value = Number(amount) || 0;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(value);
    } catch (e) {
      var symbol = CURRENCY_SYMBOLS[currency] || "";
      return symbol + value.toFixed(2);
    }
  }

  function formatDate(value) {
    if (!value) return "—";
    var d = new Date(value + "T00:00:00");
    if (isNaN(d.getTime())) return value;
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    }).format(d);
  }

  function todayPlus(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[c];
    });
  }

  var toastTimer = null;
  function toast(message, isError) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.toggle("toast--error", !!isError);
    toastEl.hidden = false;
    requestAnimationFrame(function () {
      toastEl.classList.add("is-visible");
    });
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-visible");
      setTimeout(function () {
        toastEl.hidden = true;
      }, 200);
    }, 2600);
  }

  /* ---------------- Validation ---------------- */
  function setError(name, message) {
    var input = fields[name];
    var slotId = ERROR_SLOTS[name] || name;
    var slot = document.querySelector('[data-error-for="' + slotId + '"]');
    if (input) input.classList.toggle("is-invalid", !!message);
    if (slot) slot.textContent = message || "";
  }

  function clearErrors() {
    Object.keys(fields).forEach(function (name) {
      setError(name, "");
    });
  }

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var PP_USER_RE = /^@?[a-zA-Z0-9][a-zA-Z0-9._-]{2,}$/;

  function validate() {
    clearErrors();
    var ok = true;

    if (!fields.invoice.value.trim()) {
      setError("invoice", "Enter an invoice number.");
      ok = false;
    }
    if (!fields.client.value.trim()) {
      setError("client", "Enter the client name.");
      ok = false;
    }
    if (!fields.email.value.trim()) {
      setError("email", "Enter the client email.");
      ok = false;
    } else if (!EMAIL_RE.test(fields.email.value.trim())) {
      setError("email", "Enter a valid email address.");
      ok = false;
    }

    var amount = parseFloat(fields.amount.value);
    if (isNaN(amount) || amount <= 0) {
      setError("amount", "Enter an amount greater than zero.");
      ok = false;
    } else if (amount > 1000000) {
      setError("amount", "Amount must be below 1,000,000.");
      ok = false;
    }

    if (!fields.description.value.trim()) {
      setError("description", "Describe what is being paid for.");
      ok = false;
    }

    var account = fields.account.value.trim();
    if (!account) {
      setError("account", "Add your PayPal email or PayPal.Me username.");
      ok = false;
    } else if (!EMAIL_RE.test(account) && !PP_USER_RE.test(account)) {
      setError("account", "Enter a valid PayPal email or PayPal.Me username.");
      ok = false;
    }

    return ok;
  }

  /* ---------------- Real PayPal link ---------------- */
  function buildPaypalLink(data) {
    var account = data.account.trim();

    // Email -> classic PayPal payments standard checkout.
    if (EMAIL_RE.test(account)) {
      var params = new URLSearchParams({
        cmd: "_xclick",
        business: account,
        item_name: data.invoice + " - " + data.description,
        amount: data.amount,
        currency_code: data.currency,
        invoice: data.invoice,
        no_shipping: "1",
        no_note: "1"
      });
      return "https://www.paypal.com/cgi-bin/webscr?" + params.toString();
    }

    // Username -> PayPal.Me link.
    var username = account.replace(/^@/, "");
    return (
      "https://www.paypal.me/" +
      encodeURIComponent(username) +
      "/" +
      encodeURIComponent(data.amount) +
      data.currency
    );
  }

  function readForm() {
    var amount = parseFloat(fields.amount.value);
    return {
      invoice: fields.invoice.value.trim(),
      client: fields.client.value.trim(),
      email: fields.email.value.trim(),
      amount: amount.toFixed(2),
      currency: fields.currency.value,
      description: fields.description.value.trim(),
      due: fields.due.value,
      memo: fields.memo.value.trim(),
      account: fields.account.value.trim()
    };
  }

  /* ---------------- Live preview ---------------- */
  function updatePreview() {
    var data = readForm();
    var amount = data.amount;
    var money = formatMoney(amount, data.currency);

    if (preview.invoice) preview.invoice.textContent = data.invoice || "—";
    if (preview.client) preview.client.textContent = data.client || "—";
    if (preview.email) preview.email.textContent = data.email || "—";
    if (preview.due) preview.due.textContent = formatDate(data.due);
    if (preview.description) preview.description.textContent = data.description || "—";
    if (preview.amount) preview.amount.textContent = money;

    if (preview.link) {
      if (data.account) {
        var short = EMAIL_RE.test(data.account)
          ? "paypal.com/checkout…"
          : "paypal.me/" + data.account.replace(/^@/, "") + "…";
        preview.link.textContent = short;
      } else {
        preview.link.textContent = "Add your PayPal account to preview the link";
      }
    }
  }

  /* ---------------- Render result ---------------- */
  function renderResult(data, link) {
    lastLink = { data: data, link: link };

    resultPanel.hidden = false;
    resultSummary.textContent =
      "Invoice " + data.invoice + " · " + formatMoney(data.amount, data.currency) +
      " · " + data.client;

    resultAnchor.href = link;
    resultAnchor.textContent = link;

    if (openBtn) openBtn.href = link;

    if (resultNote) {
      resultNote.hidden = false;
      resultNote.textContent =
        "Payment goes directly to " + data.account + " through PayPal. " +
        "You can share this link or send the invoice.";
    }
  }

  /* ---------------- History ---------------- */
  function loadHistory() {
    try {
      var raw = localStorage.getItem(HISTORY_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveHistory(items) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
    } catch (e) {
      /* storage may be full or blocked; ignore */
    }
  }

  function addToHistory(entry) {
    var items = loadHistory();
    items.unshift(entry);
    saveHistory(items);
    renderHistory();
  }

  function renderHistory() {
    var items = loadHistory();

    if (!items.length) {
      historyEmpty.hidden = false;
      clearHistoryBtn.hidden = true;
      historyList.innerHTML = "";
      return;
    }

    historyEmpty.hidden = true;
    clearHistoryBtn.hidden = false;

    historyList.innerHTML = items
      .map(function (item) {
        return (
          '<li class="history-item" data-id="' + escapeHtml(item.id) + '">' +
            '<div class="history-main">' +
              '<div class="history-title">' +
                "<strong>" + escapeHtml(item.invoice) + "</strong>" +
                '<span class="history-amount">' +
                  escapeHtml(formatMoney(item.amount, item.currency)) +
                "</span>" +
              "</div>" +
              '<div class="history-meta">' +
                "<span>" + escapeHtml(item.client) + "</span>" +
                "<span>" + escapeHtml(item.description) + "</span>" +
                "<span>Created " + escapeHtml(formatDate(item.createdAt.slice(0, 10))) + "</span>" +
              "</div>" +
            "</div>" +
            '<div class="history-actions">' +
              '<a class="icon-btn" href="' + escapeHtml(item.link) + '" target="_blank" rel="noopener noreferrer" aria-label="Open payment link" title="Open">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="m10 14 11-11"/></svg>' +
              "</a>" +
              '<button type="button" class="icon-btn" data-action="copy" aria-label="Copy payment link" title="Copy">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>' +
              "</button>" +
              '<button type="button" class="icon-btn icon-btn--danger" data-action="delete" aria-label="Delete payment link" title="Delete">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
              "</button>" +
            "</div>" +
          "</li>"
        );
      })
      .join("");
  }

  function deleteHistoryItem(id) {
    saveHistory(loadHistory().filter(function (item) {
      return item.id !== id;
    }));
    renderHistory();
    toast("Link removed");
  }

  /* ---------------- Clipboard / share ---------------- */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var tmp = document.createElement("textarea");
      tmp.value = text;
      tmp.setAttribute("readonly", "");
      tmp.style.position = "fixed";
      tmp.style.left = "-9999px";
      document.body.appendChild(tmp);
      tmp.select();
      try {
        document.execCommand("copy");
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        document.body.removeChild(tmp);
      }
    });
  }

  function copyLink(link) {
    copyText(link)
      .then(function () {
        toast("Payment link copied");
      })
      .catch(function () {
        window.prompt("Copy this payment link:", link);
      });
  }

  /* ---------------- Invoice download ---------------- */
  function downloadInvoice(data, link) {
    var lines = [
      "PAYLINK INVOICE",
      "================================",
      "Invoice:     " + data.invoice,
      "Client:      " + data.client,
      "Email:       " + data.email,
      "Due date:    " + (data.due || "On receipt"),
      "Description: " + data.description,
      "Amount:      " + formatMoney(data.amount, data.currency),
      "Note:        " + (data.memo || "-"),
      "",
      "Pay here: " + link,
      "",
      "Generated " + new Date().toLocaleString(),
      "Payments are processed by PayPal."
    ];
    var blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = (data.invoice || "invoice").replace(/[^a-z0-9._-]/gi, "_") + ".txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    toast("Invoice downloaded");
  }

  /* ---------------- Submit ---------------- */
  function handleSubmit(event) {
    event.preventDefault();

    if (!validate()) {
      var firstInvalid = form.querySelector(".is-invalid");
      if (firstInvalid) firstInvalid.focus();
      toast("Please fix the highlighted fields", true);
      return;
    }

    var data = readForm();
    var link = buildPaypalLink(data);

    try {
      localStorage.setItem(ACCOUNT_KEY, data.account);
    } catch (e) {
      /* ignore */
    }

    renderResult(data, link);

    addToHistory({
      id: String(Date.now()) + "-" + Math.random().toString(36).slice(2, 8),
      invoice: data.invoice,
      client: data.client,
      email: data.email,
      amount: data.amount,
      currency: data.currency,
      description: data.description,
      due: data.due,
      memo: data.memo,
      account: data.account,
      link: link,
      createdAt: new Date().toISOString()
    });

    toast("Payment link created");
    resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  /* ---------------- Init ---------------- */
  function init() {
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    if (fields.due && !fields.due.value) {
      fields.due.value = todayPlus(7);
    }

    try {
      var savedAccount = localStorage.getItem(ACCOUNT_KEY);
      if (savedAccount && fields.account && !fields.account.value) {
        fields.account.value = savedAccount;
      }
    } catch (e) {
      /* ignore */
    }

    if (form) {
      form.addEventListener("submit", handleSubmit);
      form.addEventListener("input", updatePreview);
      form.addEventListener("change", updatePreview);
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (lastLink) copyLink(lastLink.link);
      });
    }

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        if (!lastLink) return;
        var url = lastLink.link;
        if (navigator.share) {
          navigator.share({
            title: "Invoice " + lastLink.data.invoice,
            text: "Pay " + formatMoney(lastLink.data.amount, lastLink.data.currency) +
              " for invoice " + lastLink.data.invoice,
            url: url
          }).catch(function () {
            /* user cancelled */
          });
        } else {
          copyLink(url);
        }
      });
    }

    if (downloadBtn) {
      downloadBtn.addEventListener("click", function () {
        if (lastLink) downloadInvoice(lastLink.data, lastLink.link);
      });
    }

    if (historyList) {
      historyList.addEventListener("click", function (event) {
        var actionEl = event.target.closest("[data-action]");
        if (!actionEl) return;
        var item = actionEl.closest(".history-item");
        if (!item) return;
        var id = item.getAttribute("data-id");
        var action = actionEl.getAttribute("data-action");

        if (action === "delete") {
          deleteHistoryItem(id);
        } else if (action === "copy") {
          var record = loadHistory().filter(function (r) {
            return r.id === id;
          })[0];
          if (record) copyLink(record.link);
        }
      });
    }

    if (clearHistoryBtn) {
      clearHistoryBtn.addEventListener("click", function () {
        if (!loadHistory().length) return;
        if (window.confirm("Delete all saved links from this browser?")) {
          saveHistory([]);
          renderHistory();
          toast("History cleared");
        }
      });
    }

    if (menuToggle && nav) {
      menuToggle.addEventListener("click", function () {
        var open = nav.classList.toggle("is-open");
        menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
      nav.addEventListener("click", function (event) {
        if (event.target.tagName === "A") {
          nav.classList.remove("is-open");
          menuToggle.setAttribute("aria-expanded", "false");
        }
      });
    }

    if (header) {
      var onScroll = function () {
        header.classList.toggle("is-scrolled", window.scrollY > 8);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    renderHistory();
    updatePreview();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
