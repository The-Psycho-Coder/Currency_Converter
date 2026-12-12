const RATE_CACHE_KEY = "ratewise-rate-cache-v1";
const CACHE_MAX_AGE = 15 * 60 * 1000;
const amountInput = document.querySelector("#amount");
const fromSelect = document.querySelector("#fromCurrency");
const toSelect = document.querySelector("#toCurrency");
const resultValue = document.querySelector("#resultValue");
const resultCaption = document.querySelector("#resultCaption");
const exchangeRate = document.querySelector("#exchangeRate");
const updatedAt = document.querySelector("#updatedAt");
const rateBadge = document.querySelector("#rateBadge");
const formMessage = document.querySelector("#formMessage");
const convertButton = document.querySelector("#convertButton");

const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });
const inMemoryRates = new Map();
let activeRequest = 0;
let currentRate = null;

function getCurrencyName(code) {
    try {
        return currencyNames.of(code) || code;
    } catch (error) {
        console.warn(`Could not format the name for ${code}.`, error);
        return code;
    }
}

for (const select of [fromSelect, toSelect]) {
    for (const code of Object.keys(countryList).sort()) {
        const option = document.createElement("option");
        option.value = code;
        option.textContent = `${code} · ${getCurrencyName(code)}`;
        select.append(option);
    }
}

fromSelect.value = "USD";
toSelect.value = "INR";

function getPairKey(from, to) {
    return `${from}-${to}`;
}

function readSavedRates() {
    try {
        const saved = localStorage.getItem(RATE_CACHE_KEY);
        return saved ? JSON.parse(saved) : {};
    } catch (error) {
        console.warn("Saved exchange rates could not be read.", error);
        return {};
    }
}

function saveRate(from, to, rate, timestamp, provider) {
    const key = getPairKey(from, to);
    const record = { rate, timestamp, fetchedAt: Date.now(), provider };
    inMemoryRates.set(key, record);
    try {
        const rates = readSavedRates();
        rates[key] = record;
        localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(rates));
    } catch (error) {
        console.warn("The latest exchange rate could not be saved for offline use.", error);
    }
    return record;
}

function getSavedRate(from, to) {
    const key = getPairKey(from, to);
    if (inMemoryRates.has(key)) {
        return inMemoryRates.get(key);
    }
    const savedRates = readSavedRates();
    const record = savedRates[key];
    if (!record || !Number.isFinite(record.rate) || !Number.isFinite(record.timestamp)) {
        return null;
    }
    if (!Number.isFinite(record.fetchedAt)) {
        record.fetchedAt = record.timestamp;
    }
    inMemoryRates.set(key, record);
    return record;
}

function formatCurrency(value, currency) {
    return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        maximumFractionDigits: 2
    }).format(value);
}

function formatRate(rate) {
    return new Intl.NumberFormat(undefined, {
        maximumSignificantDigits: 8
    }).format(rate);
}

function formatDate(timestamp) {
    if (!Number.isFinite(timestamp)) {
        return "date unavailable";
    }
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(new Date(timestamp));
}

function setBadge(label, state) {
    rateBadge.className = `rate-badge ${state || ""}`.trim();
    rateBadge.innerHTML = '<span class="live-dot" aria-hidden="true"></span>';
    rateBadge.append(document.createTextNode(label));
}

function showRate(record, from, to, offline) {
    currentRate = record.rate;
    const amount = Number(amountInput.value);
    const isValidAmount = amountInput.value.trim() !== "" && Number.isFinite(amount) && amount >= 0;
    resultValue.textContent = isValidAmount ? formatCurrency(amount * currentRate, to) : "—";
    resultCaption.textContent = isValidAmount
        ? `${formatCurrency(isValidAmount ? amount : 0, from)} converted to ${getCurrencyName(to)}`
        : "Enter a valid amount to see your conversion.";
    exchangeRate.textContent = `1 ${from} = ${formatRate(currentRate)} ${to}`;
    updatedAt.textContent = offline
        ? `Connection unavailable · saved rate from ${formatDate(record.timestamp)}.`
        : `Rate from ${record.provider} · updated ${formatDate(record.timestamp)}.`;
    setBadge(offline ? "Saved rate" : "Rate ready", offline ? "is-offline" : "");
}

function showFailure() {
    currentRate = null;
    resultValue.textContent = "—";
    resultCaption.textContent = "We couldn’t load this exchange rate.";
    exchangeRate.textContent = `1 ${fromSelect.value} = — ${toSelect.value}`;
    updatedAt.textContent = "Check your connection and try again. Your saved rates will be used when available.";
    setBadge("Rate unavailable", "is-error");
    formMessage.textContent = "Exchange rates are temporarily unavailable. Please try again.";
}

function updateAmountDisplay() {
    const amount = Number(amountInput.value);
    const valid = amountInput.value.trim() !== "" && Number.isFinite(amount) && amount >= 0;
    formMessage.textContent = valid ? "" : "Enter an amount of zero or more.";
    if (currentRate !== null) {
        resultValue.textContent = valid
            ? formatCurrency(amount * currentRate, toSelect.value)
            : "—";
        resultCaption.textContent = valid
            ? `${formatCurrency(amount, fromSelect.value)} converted to ${getCurrencyName(toSelect.value)}`
            : "Enter a valid amount to see your conversion.";
    }
    return valid;
}

function updateCurrencyDetails() {
    document.querySelector("#fromSymbol").textContent = new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: fromSelect.value,
        maximumFractionDigits: 0
    }).formatToParts(0).find((part) => part.type === "currency").value;
    document.querySelector("#fromMonogram").textContent = countryList[fromSelect.value] || fromSelect.value.slice(0, 2);
    document.querySelector("#toMonogram").textContent = countryList[toSelect.value] || toSelect.value.slice(0, 2);
}

function renderRate(from, to, record, offline) {
    showRate(record, from, to, offline);
    updateAmountDisplay();
}

async function fetchWithTimeout(url) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 9000);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            throw new Error(`Exchange-rate service returned ${response.status}.`);
        }
        return await response.json();
    } finally {
        window.clearTimeout(timeoutId);
    }
}

async function fetchRate(from, to) {
    const providers = [
        {
            name: "open.er-api.com",
            url: `https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`,
            read(data) {
                if (data.result !== "success") {
                    throw new Error(data["error-type"] || "Exchange-rate service returned an error.");
                }
                return {
                    rate: data.rates && data.rates[to],
                    timestamp: Number(data.time_last_update_unix) * 1000
                };
            }
        },
        {
            name: "Frankfurter",
            url: `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`,
            read(data) {
                return {
                    rate: data.rates && data.rates[to],
                    timestamp: data.date ? new Date(`${data.date}T12:00:00Z`).getTime() : Date.now()
                };
            }
        }
    ];
    const errors = [];
    for (const provider of providers) {
        try {
            const data = await fetchWithTimeout(provider.url);
            const result = provider.read(data);
            if (!Number.isFinite(result.rate) || result.rate <= 0) {
                throw new Error(`${provider.name} does not provide ${to}.`);
            }
            return saveRate(from, to, result.rate, result.timestamp, provider.name);
        } catch (error) {
            errors.push(`${provider.name}: ${error.message}`);
            console.warn(`${provider.name} could not provide ${from}/${to}.`, error);
        }
    }
    throw new Error(errors.join(" "));
}

async function refreshRate(forceRefresh) {
    const from = fromSelect.value;
    const to = toSelect.value;
    const requestId = ++activeRequest;
    formMessage.textContent = "";
    updateCurrencyDetails();

    if (from === to) {
        const record = saveRate(from, to, 1, Date.now(), "Ratewise");
        renderRate(from, to, record, false);
        return;
    }

    const saved = getSavedRate(from, to);
    if (saved && !forceRefresh && Date.now() - saved.fetchedAt < CACHE_MAX_AGE) {
        renderRate(from, to, saved, false);
        return;
    }

    if (saved) {
        renderRate(from, to, saved, false);
        setBadge("Refreshing", "is-loading");
    } else {
        currentRate = null;
        resultValue.textContent = "—";
        resultCaption.textContent = "Getting the latest available rate…";
        exchangeRate.textContent = `1 ${from} = — ${to}`;
        setBadge("Getting rate", "is-loading");
    }

    convertButton.disabled = true;
    try {
        const record = await fetchRate(from, to);
        if (requestId === activeRequest) {
            renderRate(from, to, record, false);
        }
    } catch (error) {
        if (requestId === activeRequest) {
            if (saved) {
                renderRate(from, to, saved, true);
            } else {
                showFailure();
            }
            console.error("Could not retrieve an exchange rate.", error);
        }
    } finally {
        if (requestId === activeRequest) {
            convertButton.disabled = false;
        }
    }
}

document.querySelector("#converterForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (updateAmountDisplay()) {
        refreshRate(true);
    }
});

amountInput.addEventListener("input", updateAmountDisplay);
fromSelect.addEventListener("change", () => refreshRate(false));
toSelect.addEventListener("change", () => refreshRate(false));

document.querySelector("#swapButton").addEventListener("click", () => {
    const previousFrom = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = previousFrom;
    refreshRate(false);
});

document.querySelectorAll("[data-amount]").forEach((button) => {
    button.addEventListener("click", () => {
        amountInput.value = button.dataset.amount;
        updateAmountDisplay();
    });
});

updateCurrencyDetails();
refreshRate(false);
