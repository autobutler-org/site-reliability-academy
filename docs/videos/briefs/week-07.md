> Moves into its lesson when the week 7 lab lesson (#30) is built.

### The one thing

A container is an isolated Linux process packaged with its files, and Kubernetes runs it by three
contracts you write: where it can fit, when it is healthy and how much it may use.

### Hook

On July 19, 2019, Grafana Cloud suffered a roughly 30-minute outage in its Hosted Prometheus
service. Their stateful Ingester pods were large — each requested 4 CPU cores and 15 GB of RAM — so
the team had added Kubernetes Pod Priorities to make room during upgrades. When an engineer spun up
a new Cortex cluster on a Kubernetes cluster without enough spare capacity, the new pods received
the default `medium` priority while existing production pods had none, so Kubernetes evicted a
production pod, its ReplicaSet replaced it with a `medium` pod that evicted another, and the cascade
pushed every production Ingester out. Kubernetes followed its rules to the letter — so what are the rules that
decide where a container runs, when it takes traffic and when the cluster kills it?
[Grafana Labs' postmortem on the July 2019 outage](https://grafana.com/blog/how-a-production-outage-was-caused-using-kubernetes-pod-priorities/)

### Beats

1. **What a container actually is.** A container is not a tiny virtual machine; it is an ordinary
   Linux process sharing the host kernel, wrapped in walls that give it its own view of files,
   processes and network (namespaces) and caps on what it can spend (cgroups). It boots from a
   read-only image built in layers, with a thin writable layer on top that disappears when the
   container dies — which is why durable state never belongs inside a container's own filesystem.
   ([School of SRE's Containers and Orchestration](https://linkedin.github.io/school-of-sre/level102/containerization_and_orchestration/intro/)
   covers images and isolation in detail.)
   _Diagram:_ one host kernel at the bottom with two isolated processes above it, each walled off
   with read-only image layers and a disposable writable layer on top.
2. **From one pod to a reachable service.** A pod is the smallest unit Kubernetes schedules, and
   pods are mortal: their IP addresses change whenever one restarts. A Deployment keeps the right
   number of copies running; a Service gives them one stable name and spreads traffic across the
   ready ones; ConfigMaps and Secrets pass settings and credentials in without baking them into the
   image.
   _Diagram:_ a Deployment managing three pods behind one Service name, with ConfigMap and Secret
   feeding configuration into the pods from the side.
3. **Readiness and liveness answer different questions.** Readiness asks "can this pod take traffic
   right now?" — fail it, and Kubernetes stops sending new requests without killing the process.
   Liveness asks "is this process stuck and beyond saving?" — fail it, and Kubernetes restarts the
   container. Point readiness at the wrong path and running pods sit idle with zero traffic; make
   liveness too impatient for startup and Kubernetes traps a healthy app in a restart loop.
   _Diagram:_ one pod with two probes: a failed readiness check opening the traffic switch, and a
   failed liveness check triggering a restart loop.
4. **Requests place pods; limits police them.** Requests tell the scheduler how much CPU and memory
   a pod must reserve on a node — ask for more than any node has free, and the pod stays pending or
   triggers evictions like Grafana's cascade. Limits cap what the running container may consume.
   Hit a CPU limit and the kernel slows the process down; cross a memory limit and the kernel kills
   the process outright, out of memory.
   _Diagram:_ a node bin packed by pod requests, one oversized pod outside labeled "failed:
   pending," and a running pod crossing its memory ceiling labeled "failed: OOM killed."

### Handoff

The setup steps in the notes get the local cluster running on your machine. Once storefront is up,
you'll break its probes and limits on purpose — and explain why each failure looks the way it does.
