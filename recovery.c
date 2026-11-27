
#include "deadlock.h"

void recoverFromDeadlock(System *sys, bool deadlocked[]) {

    int victim = -1;
    int maxResources = -1;

    for (int i = 0; i < sys->processCount; i++) {

        if (!deadlocked[i]) {
            continue;
        }

        int resourceCount = 0;

        for (int j = 0; j < sys->resourceCount; j++) {
            resourceCount += sys->allocation[i][j];
        }

        if (resourceCount > maxResources) {
            maxResources = resourceCount;
            victim = i;
        }
    }

    if (victim == -1) {
        addEvent(sys, "Recovery skipped: no deadlocked victim.");
        return;
    }

    char message[150];

    snprintf(message, sizeof(message),
             "Recovery selected P%d as victim.", victim);

    addEvent(sys, message);

    for (int j = 0; j < sys->resourceCount; j++) {

        sys->available[j] += sys->allocation[victim][j];

        sys->allocation[victim][j] = 0;
        sys->request[victim][j] = 0;
    }

    sys->processes[victim].status = TERMINATED;

    snprintf(message, sizeof(message),
             "P%d terminated. Resources released.", victim);

    addEvent(sys, message);
}
