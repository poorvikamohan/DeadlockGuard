
#ifndef DEADLOCK_H
#define DEADLOCK_H

#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>
#include <string.h>

#define MAX_PROCESSES 10
#define MAX_RESOURCES 10
#define MAX_EVENTS 100

typedef enum {
    ACTIVE,
    TERMINATED,
    COMPLETED
} ProcessStatus;

typedef struct {
    int pid;
    ProcessStatus status;
} Process;

typedef struct {
    char message[150];
} Event;

typedef struct {
    int processCount;
    int resourceCount;

    Process processes[MAX_PROCESSES];

    int total[MAX_RESOURCES];
    int available[MAX_RESOURCES];

    int allocation[MAX_PROCESSES][MAX_RESOURCES];
    int request[MAX_PROCESSES][MAX_RESOURCES];

    Event events[MAX_EVENTS];
    int eventCount;
} System;

void initializeSystem(System *sys, int processCount,
                      int resourceCount, const int totals[]);

int allocateResource(System *sys, int pid, int rid, int count);

int requestResource(System *sys, int pid, int rid, int count);

void addEvent(System *sys, const char *message);

void displaySystem(System *sys);

int detectDeadlock(System *sys, bool deadlocked[]);

void recoverFromDeadlock(System *sys, bool deadlocked[]);

void generateResourceAllocationGraph(System *sys);

#endif
