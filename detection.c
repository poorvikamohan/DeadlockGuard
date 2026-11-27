
#include "deadlock.h"

int detectDeadlock(System *sys, bool deadlocked[]) {
    int work[MAX_RESOURCES];
    bool finish[MAX_PROCESSES] = {false};
    bool found;
    int deadlockCount = 0;

    memset(deadlocked, 0, MAX_PROCESSES * sizeof(bool));

    printf("\n========== DEADLOCK DETECTION ==========\n");

    for (int j = 0; j < sys->resourceCount; j++) {
        work[j] = sys->available[j];
    }

    for (int i = 0; i < sys->processCount; i++) {
        if (sys->processes[i].status != ACTIVE) {
            finish[i] = true;
        } else {
            bool holdsResources = false;

            for (int j = 0; j < sys->resourceCount; j++) {
                if (sys->allocation[i][j] > 0) {
                    holdsResources = true;
                    break;
                }
            }

            finish[i] = !holdsResources;
        }
    }

    do {
        found = false;

        for (int i = 0; i < sys->processCount; i++) {
            if (finish[i]) {
                continue;
            }

            bool canFinish = true;

            for (int j = 0; j < sys->resourceCount; j++) {
                if (sys->request[i][j] > work[j]) {
                    canFinish = false;
                    break;
                }
            }

            if (canFinish) {
                for (int j = 0; j < sys->resourceCount; j++) {
                    work[j] += sys->allocation[i][j];
                }

                finish[i] = true;
                found = true;

                printf("Process P%d can finish.\n", i);
            }
        }

    } while (found);

    printf("\nDeadlock Analysis:\n");

    for (int i = 0; i < sys->processCount; i++) {
        if (!finish[i]) {
            deadlocked[i] = true;
            deadlockCount++;

            printf("Process P%d is deadlocked.\n", i);
        }
    }

    if (deadlockCount == 0) {
        printf("\nNo deadlock detected!\n");
    } else {
        printf("\nDEADLOCK DETECTED!\n");
    }

    return deadlockCount;
}
