
const API = "/api";

let currentState = null;
let beforeState = null;
let afterState = null;

const $ = id => document.getElementById(id);

async function api(endpoint, body = null) {
    const options = {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json" }
    };

    if (body) options.body = JSON.stringify(body);

    const response = await fetch(`${API}/${endpoint}`, options);
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "API request failed.");
    }

    return data;
}

function notify(message) {
    $("resultContainer").textContent = message;
}

function handleError(error) {
    notify("ERROR: " + error.message);
}

function generateResourceFields() {
    const count = Number($("resourceInput").value);

    if (!Number.isInteger(count) || count < 1 || count > 10) {
        return;
    }

    $("resourceConfiguration").innerHTML = `
        <h3 class="resource-heading">Total Resource Instances</h3>
        <div class="form-grid" id="resourceFields"></div>
    `;

    for (let i = 0; i < count; i++) {
        const label = document.createElement("label");
        label.innerHTML = `
            Resource R${i}
            <input type="number" class="resource-total"
                min="0" max="1000000" value="1">
        `;
        $("resourceFields").appendChild(label);
    }
}

function generateOptions(id, count, prefix) {
    const select = $(id);
    select.innerHTML = "";

    for (let i = 0; i < count; i++) {
        const option = document.createElement("option");
        option.value = i;
        option.textContent = `${prefix}${i}`;
        select.appendChild(option);
    }
}

async function initializeSystem() {
    try {
        const processes = Number($("processInput").value);
        const resources = Number($("resourceInput").value);

        const totals = [
            ...document.querySelectorAll(".resource-total")
        ].map(input => Number(input.value));

        if (!Number.isInteger(processes) || processes < 1 || processes > 10 ||
            !Number.isInteger(resources) || resources < 1 || resources > 10 ||
            totals.length !== resources ||
            totals.some(x => !Number.isInteger(x) || x < 0 || x > 1000000)) {
            throw new Error("Enter valid process and resource configuration.");
        }

        currentState = await api("initialize", {
            processCount: processes,
            resourceCount: resources,
            total: totals
        });

        beforeState = null;
        afterState = null;

        generateOptions("processSelect", processes, "P");
        generateOptions("resourceSelect", resources, "R");

        renderDashboard(currentState);

        $("beforeGraph").textContent = "Waiting for deadlock detection...";
        $("afterGraph").textContent = "Waiting for recovery...";

        notify("System initialized successfully!");

    } catch (error) {
        handleError(error);
    }
}

function renderMatrix(title, rows, rowPrefix, resourceCount) {
    let html = `<h3>${title}</h3><div class="table-scroll"><table class="matrix-table"><thead><tr><th>Process</th>`;

    for (let j = 0; j < resourceCount; j++) {
        html += `<th>R${j}</th>`;
    }

    html += "</tr></thead><tbody>";

    rows.forEach((row, i) => {
        html += `<tr><th>${rowPrefix}${i}</th>`;

        row.forEach(value => {
            html += `<td>${value}</td>`;
        });

        html += "</tr>";
    });

    return html + "</tbody></table></div>";
}

function renderDashboard(state) {
    if (!state || !state.initialized) return;

    currentState = state;

    $("processCount").textContent = state.processCount;
    $("resourceCount").textContent = state.resourceCount;

    $("activeCount").textContent =
        state.processes.filter(p => p.status === "ACTIVE").length;

    const deadlock = state.deadlocked.length > 0;

    $("deadlockStatus").textContent =
        deadlock ? "DEADLOCK" : "SAFE";

    $("deadlockStatus").style.color =
        deadlock ? "#ef4444" : "#22c55e";

    const availableHTML = `
        <h3>Available Resources</h3>
        <div class="table-scroll">
        <table class="matrix-table">
        <thead><tr><th>Resource</th>
        ${state.available.map((_, i) => `<th>R${i}</th>`).join("")}
        </tr></thead>
        <tbody><tr><th>Instances</th>
        ${state.available.map(v => `<td>${v}</td>`).join("")}
        </tr></tbody></table></div>
    `;

    const totalHTML = `
        <h3>Total Resources</h3>
        <div class="table-scroll">
        <table class="matrix-table">
        <thead><tr><th>Resource</th>
        ${state.total.map((_, i) => `<th>R${i}</th>`).join("")}
        </tr></thead>
        <tbody><tr><th>Instances</th>
        ${state.total.map(v => `<td>${v}</td>`).join("")}
        </tr></tbody></table></div>
    `;

    $("matrixContainer").innerHTML =
        availableHTML +
        totalHTML +
        renderMatrix("Allocation Matrix",
            state.allocation, "P", state.resourceCount) +
        renderMatrix("Request Matrix",
            state.request, "P", state.resourceCount);

    renderEvents(state.events);
    drawGraph("currentGraph", state);
}

function renderEvents(events) {
    const container = $("eventLog");
    container.innerHTML = "";

    if (!events.length) {
        container.textContent = "No events recorded.";
        return;
    }

    [...events].reverse().forEach((event, index) => {
        const item = document.createElement("div");
        item.className = "event-item";

        const number = document.createElement("span");
        number.textContent = `#${events.length - index}`;

        const message = document.createElement("span");
        message.textContent = event;

        item.append(number, message);
        container.appendChild(item);
    });
}

function drawGraph(containerId, state) {
    const container = $(containerId);

    if (!state || !state.initialized) return;

    if (typeof cytoscape === "undefined") {
        container.textContent =
            "Cytoscape library unavailable. Check internet connection.";
        return;
    }

    container.innerHTML = "";

    const elements = [];

    for (let i = 0; i < state.processCount; i++) {
        elements.push({
            data: {
                id: `P${i}`,
                label: `P${i}`,
                type: "process",
                deadlocked: state.deadlocked.includes(i),
                status: state.processes[i].status
            }
        });
    }

    for (let j = 0; j < state.resourceCount; j++) {
        elements.push({
            data: {
                id: `R${j}`,
                label: `R${j}\nTotal: ${state.total[j]}\nAvailable: ${state.available[j]}`,
                type: "resource"
            }
        });
    }

    for (let i = 0; i < state.processCount; i++) {
        for (let j = 0; j < state.resourceCount; j++) {

            const allocated = state.allocation[i][j];
            const requested = state.request[i][j];

            if (allocated > 0) {
                elements.push({
                    data: {
                        id: `A${i}_${j}`,
                        source: `R${j}`,
                        target: `P${i}`,
                        label: `Allocated: ${allocated}`,
                        type: "allocation"
                    }
                });
            }

            if (requested > 0) {
                elements.push({
                    data: {
                        id: `Q${i}_${j}`,
                        source: `P${i}`,
                        target: `R${j}`,
                        label: `Requested: ${requested}`,
                        type: "request"
                    }
                });
            }
        }
    }

    const cy = cytoscape({
        container,
        elements,
        layout: {
            name: "cose",
            animate: true,
            padding: 35
        },
        style: [
            {
                selector: "node",
                style: {
                    "label": "data(label)",
                    "text-wrap": "wrap",
                    "text-valign": "center",
                    "text-halign": "center",
                    "font-size": 12,
                    "color": "#ffffff",
                    "background-color": "#334155",
                    "width": 75,
                    "height": 55
                }
            },
            {
                selector: 'node[type="process"]',
                style: {
                    "shape": "round-rectangle",
                    "background-color": "#2563eb"
                }
            },
            {
                selector: 'node[type="resource"]',
                style: {
                    "shape": "ellipse",
                    "background-color": "#a16207",
                    "width": 95,
                    "height": 95
                }
            },
            {
                selector: 'node[deadlocked = true]',
                style: {
                    "background-color": "#dc2626",
                    "border-width": 4,
                    "border-color": "#fca5a5"
                }
            },
            {
                selector: "edge",
                style: {
                    "width": 2,
                    "curve-style": "bezier",
                    "target-arrow-shape": "triangle",
                    "target-arrow-color": "#94a3b8",
                    "line-color": "#94a3b8",
                    "label": "data(label)",
                    "font-size": 9,
                    "color": "#e2e8f0",
                    "text-background-color": "#0f172a",
                    "text-background-opacity": 1
                }
            },
            {
                selector: 'edge[type="request"]',
                style: {
                    "line-color": "#ef4444",
                    "target-arrow-color": "#ef4444",
                    "line-style": "dashed"
                }
            },
            {
                selector: 'edge[type="allocation"]',
                style: {
                    "line-color": "#22c55e",
                    "target-arrow-color": "#22c55e"
                }
            }
        ]
    });

    cy.fit(undefined, 25);
}

async function performOperation(endpoint) {
    try {
        if (!currentState || !currentState.initialized) {
            throw new Error("Initialize the system first.");
        }

        const data = {
            pid: Number($("processSelect").value),
            rid: Number($("resourceSelect").value),
            count: Number($("instanceInput").value)
        };

        if (!Number.isInteger(data.count) || data.count < 1) {
            throw new Error("Enter a positive integer instance count.");
        }

        const result = await api(endpoint, data);

        beforeState = null;
        afterState = null;

        renderDashboard(result);

        notify(
            endpoint === "allocate"
                ? "Resource allocation successful!"
                : "Resource request recorded successfully!"
        );

    } catch (error) {
        handleError(error);
    }
}

async function detectDeadlock() {
    try {
        const result = await api("detect", {});

        beforeState = result.beforeGraph;
        afterState = null;

        renderDashboard(result);

        drawGraph("beforeGraph", beforeState);
        $("afterGraph").textContent = "Waiting for recovery...";

        notify(result.message);

    } catch (error) {
        handleError(error);
    }
}

async function recoverSystem() {
    try {
        const result = await api("recover", {});

        beforeState = result.beforeGraph;
        afterState = result.afterGraph;

        renderDashboard(result);

        drawGraph("beforeGraph", beforeState);
        drawGraph("afterGraph", afterState);

        notify(result.message);

    } catch (error) {
        handleError(error);
    }
}

// ---------------- EVENT LISTENERS ----------------

$("resourceInput").addEventListener(
    "change", generateResourceFields
);

$("initializeBtn").addEventListener(
    "click", initializeSystem
);

$("allocateBtn").addEventListener(
    "click", () => performOperation("allocate")
);

$("requestBtn").addEventListener(
    "click", () => performOperation("request")
);

$("detectBtn").addEventListener(
    "click", detectDeadlock
);

$("recoverBtn").addEventListener(
    "click", recoverSystem
);

generateResourceFields();
