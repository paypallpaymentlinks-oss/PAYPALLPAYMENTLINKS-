/**
 * PayLink — frontend logic
 *
 * On submit it asks a small backend to create a PayPal payment link.
 * When that backend is not available (for example on GitHub Pages),
 * it falls back to a clearly-labelled demo link so the page still works.
 *
 * Never put PayPal client secrets in this file.
 */
(function () {
  "use strict";

  var form = document.getElementById("payment-link-form");
  var generateBtn = document.getElementById("generate-payment-link-btn");
  var amountInput = document.getElementById("demo-amount");
  var descriptionInput = document.getElementById("demo-description");
  var resultBox = document.getElementById("payment-link-result");
  var linkAnchor = document.getElementById("payment-link-anchor");
  var copyBtn = document.getElementById("copy-payment-link-btn");
  var noteEl = document.getElementById("payment-link-note");
  var loadingEl = document.getElementById("payment-link-loading");
  var errorEl = document.getElementById("payment-link-error");
  var header = document.querySelector(".site-header");

  // Point this at your real backend. It must call PayPal from the server side.
  var API_URL = window.PAYLINK_API_URL || "/api/paypal/create-payment-link";
  var REQUEST_TIMEOUT = 8000;

  if (!form) return;

  function setLoading(isLoading) {
    if (loadingEl) loadingEl.hidden = !isLoading;
    generateBtn.disabled = isLoading;
    generateBtn.querySelector(".btn-label").textContent = isLoading
      ? "Generating…"
      : "Generate payment link";
  }

  function clearStates() {
    errorEl.hidden = true;
    errorEl.textContent = "";
    resultBox.hidden = true;
    if (noteEl) noteEl.hidden = true;
  }

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    resultBox.hidden = true;
  }

  function showLink(url, isDemo) {
    linkAnchor.href = url;
    linkAnchor.textContent = url;
    resultBox.hidden = false;

    if (noteEl) {
      noteEl.hidden = !isDemo;
      if (isDemo) {
        noteEl.textContent =
          "Demo mode: no payment backend is connected, so this sample link does not " +
          "charge anyone. Deploy the included server route to create real PayPal links.";
      }
    }
  }

  function buildDemoLink(amount, description) {
    var url = new URL(window.location.href);
    url.hash = "";
    url.search = "";
    url.searchParams.set("amount", amount);
    if (description) url.searchParams.set("description", description);
    return url.toString();
  }

  function timeoutSignal(ms) {
    if (typeof AbortController === "undefined") return null;
    var controller = new AbortController();
    setTimeout(function () {
      controller.abort();
    }, ms);
    return controller.signal;
  }

  async function requestPaymentLink(amount, description) {
    var response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: amount,
        currency: "USD",
        description: description
      }),
      signal: timeoutSignal(REQUEST_TIMEOUT)
    });

    if (!response.ok) {
      throw new Error("Backend responded with " + response.status);
    }

    var data = await response.json();
    if (!data || !data.payment_link) {
      throw new Error("Backend did not return a payment link");
    }
    return data.payment_link;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    clearStates();

    var amount = parseFloat(amountInput.value);
    var description = (descriptionInput.value || "").trim();

    if (isNaN(amount) || amount <= 0) {
      showError("Please enter a valid positive amount.");
      amountInput.focus();
      return;
    }
    if (amount > 1000000) {
      showError("Please enter an amount below $1,000,000.");
      amountInput.focus();
      return;
    }

    setLoading(true);
    try {
      var realLink = await requestPaymentLink(amount.toFixed(2), description);
      showLink(realLink, false);
    } catch (err) {
      // Static hosting / no backend: keep the demo usable.
      console.warn("Payment backend unavailable, using demo link:", err);
      showLink(buildDemoLink(amount.toFixed(2), description), true);
    } finally {
      setLoading(false);
    }
  }

  function copyLink() {
    var link = linkAnchor.href;
    if (!link || link === "#") return;

    var done = function () {
      var original = copyBtn.textContent;
      copyBtn.textContent = "Copied!";
      setTimeout(function () {
        copyBtn.textContent = original;
      }, 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(function () {
        fallbackCopy(link, done);
      });
    } else {
      fallbackCopy(link, done);
    }
  }

  function fallbackCopy(text, done) {
    var tmp = document.createElement("textarea");
    tmp.value = text;
    tmp.setAttribute("readonly", "");
    tmp.style.position = "fixed";
    tmp.style.left = "-9999px";
    document.body.appendChild(tmp);
    tmp.select();
    try {
      document.execCommand("copy");
      done();
    } catch (e) {
      window.prompt("Copy this link:", text);
    }
    document.body.removeChild(tmp);
  }

  form.addEventListener("submit", handleSubmit);
  copyBtn.addEventListener("click", copyLink);

  // Add a subtle border to the header once the page is scrolled.
  if (header) {
    var onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
})();
