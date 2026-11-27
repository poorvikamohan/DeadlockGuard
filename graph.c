
#include "deadlock.h"

void generateResourceAllocationGraph(System *sys) {

    FILE *fp = fopen("output/deadlock_graph.dot", "w");

    if (fp == NULL) {
        printf("\nError: Could not create graph file!\n");
        return;
    }

    fprintf(fp, "digraph ResourceAllocationGraph {\n");
    fprintf(fp, "    rankdir=LR;\n");
    fprintf(fp, "    node [style=filled, fontname=Arial];\n");
    fprintf(fp, "    edge [fontname=Arial];\n\n");

    // Create process nodes
    for (int i = 0; i < sys->processCount; i++) {
        fprintf(fp,
            "    P%d [shape=box, fillcolor=lightblue, label=\"P%d\"];\n",
            i, i);
    }

    fprintf(fp, "\n");

    // Create resource nodes
    for (int j = 0; j < sys->resourceCount; j++) {
        fprintf(fp,
            "    R%d [shape=ellipse, fillcolor=lightyellow, "
            "label=\"R%d\\nTotal: %d\\nAvailable: %d\"];\n",
            j, j, sys->total[j], sys->available[j]);
    }

    fprintf(fp, "\n");

    // Allocation edges: Resource -> Process
    for (int i = 0; i < sys->processCount; i++) {
        for (int j = 0; j < sys->resourceCount; j++) {

            if (sys->allocation[i][j] > 0) {
                fprintf(fp,
                    "    R%d -> P%d [label=\"Allocated: %d\"];\n",
                    j, i, sys->allocation[i][j]);
            }
        }
    }

    fprintf(fp, "\n");

    // Request edges: Process -> Resource
    for (int i = 0; i < sys->processCount; i++) {
        for (int j = 0; j < sys->resourceCount; j++) {

            if (sys->request[i][j] > 0) {
                fprintf(fp,
                    "    P%d -> R%d [label=\"Requested: %d\", color=red];\n",
                    i, j, sys->request[i][j]);
            }
        }
    }

    fprintf(fp, "}\n");

    fclose(fp);

    printf("\nResource Allocation Graph generated successfully!\n");
    printf("File location: output/deadlock_graph.dot\n");
}
