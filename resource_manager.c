
#include "deadlock.h"

void addEvent(System *sys, const char *message) {

    if (sys->eventCount >= MAX_EVENTS) {
        return;
    }

    snprintf(
        sys->events[sys->eventCount].message,
        sizeof(sys->events[sys->eventCount].message),
        "%s",
        message
    );

    sys->eventCount++;
}

void initializeSystem(System *sys, int processCount,
                      int resourceCount, const int totals[]) {

    memset(sys, 0, sizeof(System));

    if (processCount < 1 || processCount > MAX_PROCESSES ||
        resourceCount < 1 || resourceCount > MAX_RESOURCES) {
        return;
    }

    sys->processCount = processCount;
    sys->resourceCount = resourceCount;

    for (int i = 0; i < processCount; i++) {
        sys->processes[i].pid = i;
        sys->processes[i].status = ACTIVE;
    }

    for (int j = 0; j < resourceCount; j++) {

        if (totals[j] < 0) {
            memset(sys, 0, sizeof(System));
            return;
        }

        sys->total[j] = totals[j];
        sys->available[j] = totals[j];
    }

    addEvent(sys, "System initialized successfully.");
}

int allocateResource(System *sys, int pid, int rid, int count) {

    if (pid < 0 || pid >= sys->processCount ||
        rid < 0 || rid >= sys->resourceCount || count <= 0) {
        return 0;
    }

    if (sys->processes[pid].status != ACTIVE) {
        return 0;
    }

    if (count > sys->available[rid]) {
        return 0;
    }

    sys->allocation[pid][rid] += count;
    sys->available[rid] -= count;

    char message[150];

    snprintf(message, sizeof(message),
             "%d instance(s) of R%d allocated to P%d.",
             count, rid, pid);

    addEvent(sys, message);

    return 1;
}

int requestResource(System *sys, int pid, int rid, int count) {

    if (pid < 0 || pid >= sys->processCount ||
        rid < 0 || rid >= sys->resourceCount || count <= 0) {
        return 0;
    }

    if (sys->processes[pid].status != ACTIVE) {
        return 0;
    }

    if (sys->request[pid][rid] > 1000000 - count) {
        return 0;
    }

    sys->request[pid][rid] += count;

    char message[150];

    snprintf(message, sizeof(message),
             "P%d requested %d instance(s) of R%d.",
             pid, count, rid);

    addEvent(sys, message);

    return 1;
}

void displaySystem(System *sys) {

    printf("\nAVAILABLE RESOURCES\n");

    for (int j = 0; j < sys->resourceCount; j++) {
        printf("R%d: %d\n", j, sys->available[j]);
    }

    printf("\nALLOCATION MATRIX\n");

    for (int i = 0; i < sys->processCount; i++) {
        for (int j = 0; j < sys->resourceCount; j++) {
            printf("%d ", sys->allocation[i][j]);
        }
        printf("\n");
    }

    printf("\nREQUEST MATRIX\n");

    for (int i = 0; i < sys->processCount; i++) {
        for (int j = 0; j < sys->resourceCount; j++) {
            printf("%d ", sys->request[i][j]);
        }
        printf("\n");
    }
}
