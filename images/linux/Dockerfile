# The week 5 mission box: Alpine for 32-bit x86, booted by v86 from one kernel and one initramfs.
# The initramfs is the whole root filesystem, so a v86 snapshot holds everything a mission needs.
# `make build/linux-image` builds it; README.md says what comes out.

ARG ALPINE=i386/alpine:3.25.1

FROM ${ALPINE} AS daemon
RUN apk add --no-cache gcc musl-dev
COPY inkwelld.c /src/inkwelld.c
RUN gcc -Os -static -Wall -Wextra -Werror -o /inkwelld /src/inkwelld.c && strip /inkwelld

# The kernel, and the two modules `ss` needs. Nothing else from the kernel package goes in the box.
FROM ${ALPINE} AS kernel
RUN apk add --no-cache linux-virt
RUN release="$(basename /lib/modules/*)" \
    && mkdir -p "/kernel/lib/modules/${release}/kernel" \
    && find /lib/modules -name 'inet_diag.ko*' -o -name 'tcp_diag.ko*' \
        | xargs -I{} cp {} "/kernel/lib/modules/${release}/kernel/" \
    && depmod -b /kernel "${release}" 2>/dev/null \
    && cp /boot/vmlinuz-virt /kernel/vmlinuz \
    && apk list --installed linux-virt 2>/dev/null >/kernel/packages.txt

FROM ${ALPINE} AS box
RUN apk add --no-cache \
        busybox-openrc \
        git \
        iproute2-ss \
        lsof \
        openrc \
        procps-ng \
        socat \
    && rm -rf /var/cache/apk/* /etc/motd \
    # The box has no network: Git's HTTP programs would only make every snapshot bigger.
    && rm /usr/libexec/git-core/git-http-* /usr/libexec/git-core/git-remote-* /usr/bin/git-shell
COPY --from=daemon /inkwelld /usr/local/bin/inkwelld
RUN for name in admin backup billing digest metrics report rollup search web; do \
        cp /usr/local/bin/inkwelld "/usr/local/bin/${name}"; \
    done \
    && rm /usr/local/bin/inkwelld
COPY --from=kernel /kernel/lib/modules /lib/modules
COPY rootfs/ /
RUN /opt/sra/build-fixtures

# Every package in the box with its version and license: what a notice on the site has to list.
COPY --from=kernel /kernel/packages.txt /kernel-packages.txt
RUN mkdir /out \
    && { cat /kernel-packages.txt; apk list --installed 2>/dev/null; } | sort >/out/packages.txt \
    && rm /kernel-packages.txt \
    && find . -xdev ! -path './out*' ! -path ./etc/hostname ! -path ./etc/hosts ! -path ./etc/resolv.conf \
        | cpio -o -H newc 2>/dev/null | gzip -9 >/out/initramfs.gz

FROM scratch AS out
COPY --from=kernel /kernel/vmlinuz /vmlinuz
COPY --from=box /out/ /
