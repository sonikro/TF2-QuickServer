# Shared TF2 server base image. Every fat variant inherits the expensive layers
# that only change with the TF2 version, SourceMod pin or base scripts: the
# runtime libraries, the SteamCMD TF2 install, SourceMod/MetaMod and the base
# entrypoints. A `tf2version.txt` bump rebuilds this image once per run instead
# of once per variant; variants only add plugins, configs and maps on top.

# Stage 1 : Download Sourcemod and Metamod
FROM ubuntu:22.04 AS sourcemod-metamod
WORKDIR /download
ARG INSTALL_DIR=/server/tf
RUN mkdir -p "${INSTALL_DIR}"

ARG METAMOD_VERSION=1.12.0-git1219
ARG METAMOD_FILE_NAME=mmsource-${METAMOD_VERSION}-linux.tar.gz
ARG METAMOD_URL=https://mms.alliedmods.net/mmsdrop/1.12/${METAMOD_FILE_NAME}
ARG METAMOD_CHECKSUM=f16e67d8de30a46edb2aee8909a885f9f025993284596bb0cfc83b5b32eae05f
ADD --checksum=sha256:${METAMOD_CHECKSUM} ${METAMOD_URL} .
RUN tar xf "${METAMOD_FILE_NAME}" -C "${INSTALL_DIR}/"

# TF2 11267535 repacked tier1's KeyValues layout and SourceMod compiles its own copy
# of it, so stock builds misread every KeyValues handed to the game and crash the
# server (weapon inspect, logstf's post-match panel). Upstream fixed this in
# 03865e00 (2026-10-02, "Fix crash related to KeyValues for sdk2013/2025 games"),
# shipped from 1.12.0-git7262 onwards, so we are back on the official smdrop tarball
# and no longer depend on the serveme.tf rebuild.
ARG SOURCEMOD_VERSION=1.12.0-git7263
ARG SOURCEMOD_FILE_NAME=sourcemod-${SOURCEMOD_VERSION}-linux.tar.gz
ARG SOURCEMOD_URL=https://sm.alliedmods.net/smdrop/1.12/${SOURCEMOD_FILE_NAME}
ARG SOURCEMOD_CHECKSUM=42b2289a0089790661714d661b389135151fd926d309848565e2f7e64f8e7983
ADD --checksum=sha256:${SOURCEMOD_CHECKSUM} ${SOURCEMOD_URL} .
RUN tar xf "${SOURCEMOD_FILE_NAME}" -C "${INSTALL_DIR}/"

# Stage 2 : Base server image
FROM steamcmd/steamcmd:ubuntu-22

RUN export DEBIAN_FRONTEND=noninteractive \
  && export TZ=Etc/UTC \
  && dpkg --add-architecture i386 \
  && apt-get -y update \
  && apt-get install -y software-properties-common \
  && add-apt-repository multiverse \
  && apt-get -y update \
  && apt-get install -y --no-install-recommends --no-install-suggests \
  lib32gcc-s1 \
  lib32z1 \
  libncurses5:i386 \
  libbz2-1.0:i386 \
  lib32stdc++6 \
  libtinfo5:i386 \
  libcurl3-gnutls:i386 \
  libssl3:i386 \
  libglib2.0-0 \
  ca-certificates \
  wget \
  unzip \
  gettext-base \
  libbsd0 \
  iproute2 \
  && rm -rf /var/lib/apt/lists/*

ARG USER=tf2
ARG HOME=/home/$USER
ARG SERVER_DIR=$HOME/server
ARG APP_ID=232250

ENV USER=$USER
ENV HOME=$HOME
ENV SERVER_DIR=$SERVER_DIR
ENV APP_ID=$APP_ID
ENV SRCDS_EXEC=srcds_run

RUN useradd --home-dir $HOME --create-home --shell /bin/bash $USER
USER $USER
WORKDIR $HOME

# Copies tf2version.txt to make the layer stale when the TF2 version is updated
COPY ./variants/base/maps_to_keep ./variants/base/tf2.txt.template ./tf2version.txt $HOME/
COPY --chmod=755 ./variants/base/install_tf2.sh $HOME/
RUN envsubst < $HOME/tf2.txt.template > $HOME/tf2.txt \
  && steamcmd +help +quit \
  && $HOME/install_tf2.sh \
  && find $SERVER_DIR/tf/maps -type f | grep -v "$(cat maps_to_keep)" | xargs rm -rf \
  && rm maps_to_keep \
  && mkdir -p $HOME/.steam \
  && ln -s $HOME/.local/share/Steam/steamcmd/linux32 $HOME/.steam/sdk32 \
  && ln -s $HOME/.local/share/Steam/steamcmd $HOME/.steam/steamcmd \
  && find $SERVER_DIR/hl2 $SERVER_DIR/tf -maxdepth 1 -name '*.sound.cache' -delete \
  && rm -rf $HOME/.local/share/Steam/steamcmd/linux64 \
    $HOME/.local/share/Steam/steamcmd/siteserverui \
    $HOME/tf2version.txt

COPY ./variants/base/tf/cfg/server.cfg.template ${SERVER_DIR}/tf/cfg/server.cfg.template
COPY ./variants/base/rcon ${SERVER_DIR}/rcon

ENV IP=0.0.0.0
ENV PORT=27015
ENV CLIENT_PORT=27016
ENV STEAM_PORT=27018
ENV STV_PORT=27020
ENV SERVER_TOKEN=""
ENV ENABLE_FAKE_IP=0

ENV RCON_PASSWORD="123456"
ENV SERVER_HOSTNAME="A Team Fortress 2 server"
ENV SERVER_PASSWORD=
ENV STV_NAME="Source TV"
ENV STV_TITLE="A Team Fortress 2 server Source TV"
ENV STV_PASSWORD=
ENV DOWNLOAD_URL="https://maps.sonikro.com/fastdl/"

WORKDIR $SERVER_DIR
COPY ./variants/base/entrypoint.sh .
COPY ./variants/base/healthcheck.sh .

COPY --from=sourcemod-metamod --chown=tf2 /server/tf/ "${SERVER_DIR}/tf/"
