
from flask import Flask, request, jsonify, send_from_directory
from pathlib import Path
import ctypes
import os
import platform

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
OUTPUT = ROOT / "output"

OUTPUT.mkdir(exist_ok=True)

app = Flask(__name__)

# ---------------- C STRUCTURES ----------------

MAX_PROCESSES = 10
MAX_RESOURCES = 10
MAX_EVENTS = 100

class Process(ctypes.Structure):
    _fields_ = [
        ("pid", ctypes.c_int),
        ("status", ctypes.c_int)
    ]

class Event(ctypes.Structure):
    _fields_ = [
        ("message", ctypes.c_char * 150)
    ]

class System(ctypes.Structure):
    _fields_ = [
        ("processCount", ctypes.c_int),
        ("resourceCount", ctypes.c_int),
        ("processes", Process * MAX_PROCESSES),
        ("total", ctypes.c_int * MAX_RESOURCES),
        ("available", ctypes.c_int * MAX_RESOURCES),
        ("allocation", (ctypes.c_int * MAX_RESOURCES) * MAX_PROCESSES),
        ("request", (ctypes.c_int * MAX_RESOURCES) * MAX_PROCESSES),
        ("events", Event * MAX_EVENTS),
        ("eventCount", ctypes.c_int)
    ]

# ---------------- LOAD C BACKEND ----------------

# Load the correct C backend for the operating system
if platform.system() == "Windows":
    library_path = ROOT / "deadlock.dll"
else:
    library_path = ROOT / "libdeadlock.so"

if not library_path.exists():
    raise FileNotFoundError(
        f"DeadlockGuard backend not found: {library_path}"
    )

backend = ctypes.CDLL(str(library_path))

backend.initializeSystem.argtypes = [
    ctypes.POINTER(System),
    ctypes.c_int,
    ctypes.c_int,
    ctypes.POINTER(ctypes.c_int)
]
backend.initializeSystem.restype = None

backend.allocateResource.argtypes = [
    ctypes.POINTER(System),
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int
]
backend.allocateResource.restype = ctypes.c_int

backend.requestResource.argtypes = [
    ctypes.POINTER(System),
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int
]
backend.requestResource.restype = ctypes.c_int

backend.detectDeadlock.argtypes = [
    ctypes.POINTER(System),
    ctypes.POINTER(ctypes.c_bool)
]
backend.detectDeadlock.restype = ctypes.c_int

backend.recoverFromDeadlock.argtypes = [
    ctypes.POINTER(System),
    ctypes.POINTER(ctypes.c_bool)
]
backend.recoverFromDeadlock.restype = None

backend.generateResourceAllocationGraph.argtypes = [
    ctypes.POINTER(System)
]
backend.generateResourceAllocationGraph.restype = None

system = System()
initialized = False
last_detection = []
before_recovery = None
after_recovery = None


# ---------------- SYSTEM STATE ----------------

def get_state():

    if not initialized:
        return {"initialized": False}

    processes = []
    for i in range(system.processCount):
        processes.append({
            "pid": i,
            "status": (
                "ACTIVE" if system.processes[i].status == 0
                else "TERMINATED" if system.processes[i].status == 1
                else "COMPLETED"
            )
        })

    events = []

    for i in range(system.eventCount):
        events.append(
            system.events[i].message.decode(
                "utf-8", errors="replace"
            )
        )

    return {
        "initialized": True,
        "processCount": system.processCount,
        "resourceCount": system.resourceCount,
        "processes": processes,
        "total": [
            system.total[j]
            for j in range(system.resourceCount)
        ],
        "available": [
            system.available[j]
            for j in range(system.resourceCount)
        ],
        "allocation": [
            [
                system.allocation[i][j]
                for j in range(system.resourceCount)
            ]
            for i in range(system.processCount)
        ],
        "request": [
            [
                system.request[i][j]
                for j in range(system.resourceCount)
            ]
            for i in range(system.processCount)
        ],
        "deadlocked": last_detection,
        "status": (
            "DEADLOCK" if last_detection else "SAFE"
        ),
        "events": events
    }


def graph_snapshot():
    state = get_state()
    return state


def run_detection():

    global last_detection

    deadlocked = (ctypes.c_bool * MAX_PROCESSES)()

    count = backend.detectDeadlock(
        ctypes.byref(system),
        deadlocked
    )

    last_detection = [
        i for i in range(system.processCount)
        if deadlocked[i]
    ]

    backend.generateResourceAllocationGraph(
        ctypes.byref(system)
    )

    return count, deadlocked


# ---------------- FRONTEND ----------------

@app.route("/")
def index():
    return send_from_directory(FRONTEND, "index.html")


@app.route("/<path:filename>")
def frontend_files(filename):
    return send_from_directory(FRONTEND, filename)


# ---------------- INITIALIZE ----------------

@app.route("/api/initialize", methods=["POST"])
def initialize():

    global initialized
    global last_detection
    global before_recovery
    global after_recovery

    data = request.get_json(silent=True) or {}

    try:
        process_count = int(data["processCount"])
        resource_count = int(data["resourceCount"])
        totals = data["total"]

        if not 1 <= process_count <= 10:
            raise ValueError("Processes must be between 1 and 10.")

        if not 1 <= resource_count <= 10:
            raise ValueError("Resources must be between 1 and 10.")

        if len(totals) != resource_count:
            raise ValueError("Incorrect number of resource totals.")

        totals = [int(x) for x in totals]

        if any(x < 0 for x in totals):
            raise ValueError("Resource totals cannot be negative.")

        if any(x > 1000000 for x in totals):
            raise ValueError("Resource totals are too large.")

        total_array = (ctypes.c_int * resource_count)(*totals)

        backend.initializeSystem(
            ctypes.byref(system),
            process_count,
            resource_count,
            total_array
        )

        initialized = system.processCount > 0
        last_detection = []
        before_recovery = None
        after_recovery = None

        if not initialized:
            return jsonify({"error": "Initialization failed."}), 400

        backend.generateResourceAllocationGraph(
            ctypes.byref(system)
        )

        return jsonify(get_state())

    except (KeyError, TypeError, ValueError) as error:
        return jsonify({"error": str(error)}), 400


# ---------------- ALLOCATION ----------------

@app.route("/api/allocate", methods=["POST"])
def allocate():

    global last_detection

    if not initialized:
        return jsonify({"error": "Initialize the system first."}), 400

    data = request.get_json(silent=True) or {}

    try:
        pid = int(data["pid"])
        rid = int(data["rid"])
        count = int(data["count"])

        result = backend.allocateResource(
            ctypes.byref(system), pid, rid, count
        )

        if not result:
            return jsonify({
                "error": "Allocation rejected. Check process, resource and available instances."
            }), 400

        last_detection = []

        backend.generateResourceAllocationGraph(
            ctypes.byref(system)
        )

        return jsonify(get_state())

    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Invalid allocation input."}), 400


# ---------------- REQUEST ----------------

@app.route("/api/request", methods=["POST"])
def resource_request():

    global last_detection

    if not initialized:
        return jsonify({"error": "Initialize the system first."}), 400

    data = request.get_json(silent=True) or {}

    try:
        pid = int(data["pid"])
        rid = int(data["rid"])
        count = int(data["count"])

        result = backend.requestResource(
            ctypes.byref(system), pid, rid, count
        )

        if not result:
            return jsonify({
                "error": "Request rejected. Check the input and process status."
            }), 400

        last_detection = []

        backend.generateResourceAllocationGraph(
            ctypes.byref(system)
        )

        return jsonify(get_state())

    except (KeyError, TypeError, ValueError):
        return jsonify({"error": "Invalid request input."}), 400


# ---------------- DETECTION ----------------

@app.route("/api/detect", methods=["POST"])
def detect():

    global before_recovery
    global after_recovery

    if not initialized:
        return jsonify({"error": "Initialize the system first."}), 400

    before_recovery = graph_snapshot()
    after_recovery = None

    count, deadlocked = run_detection()

    result = get_state()
    result["deadlockCount"] = count
    result["beforeGraph"] = before_recovery

    result["message"] = (
        "Deadlock detected!" if count > 0
        else "No deadlock detected. System is safe."
    )

    return jsonify(result)


# ---------------- RECOVERY ----------------

@app.route("/api/recover", methods=["POST"])
def recover():

    global last_detection
    global before_recovery
    global after_recovery

    if not initialized:
        return jsonify({"error": "Initialize the system first."}), 400

    count, deadlocked = run_detection()

    if count == 0:
        return jsonify({
            "error": "No deadlock exists. Recovery is not required.",
            **get_state()
        }), 400

    if before_recovery is None:
        before_recovery = graph_snapshot()

    recovered_processes = []

    # Recover one victim at a time and re-run detection.
    # Stop when safe or after every process has been considered.
    for _ in range(system.processCount):

        count, deadlocked = run_detection()

        if count == 0:
            break

        victims_before = list(last_detection)

        backend.recoverFromDeadlock(
            ctypes.byref(system),
            deadlocked
        )

        recovered_processes.extend(
            pid for pid in victims_before
            if system.processes[pid].status == 1
            and pid not in recovered_processes
        )

    remaining, _ = run_detection()

    after_recovery = graph_snapshot()

    result = get_state()
    result["beforeGraph"] = before_recovery
    result["afterGraph"] = after_recovery
    result["recoveredProcesses"] = recovered_processes
    result["deadlockCount"] = remaining
    result["message"] = (
        "Recovery completed. System is now safe."
        if remaining == 0
        else "Recovery attempted. Some deadlocked processes remain."
    )

    return jsonify(result)


# ---------------- STATUS ----------------

@app.route("/api/state", methods=["GET"])
def state():
    return jsonify(get_state())


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
