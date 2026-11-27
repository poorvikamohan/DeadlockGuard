
#include "deadlock.h"

int main() {

    System system = {0};

    bool deadlocked[MAX_PROCESSES] = {false};

    initializeSystem(&system);

    if (system.processCount == 0) {
        return 1;
    }

    allocateResource(&system);
    allocateResource(&system);

    requestResource(&system);
    requestResource(&system);

    displaySystem(&system);

    int count = detectDeadlock(&system, deadlocked);

    generateResourceAllocationGraph(&system);

    if (count > 0) {

        recoverFromDeadlock(&system, deadlocked);

        displaySystem(&system);

        printf("\n===== VERIFYING RECOVERY =====\n");

        detectDeadlock(&system, deadlocked);

        generateResourceAllocationGraph(&system);
    }

    return 0;
}
