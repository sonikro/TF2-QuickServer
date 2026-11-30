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

# Stage 2: Download Plugins
FROM ubuntu:22.04 AS plugins

SHELL ["/bin/bash", "-c"]

RUN export DEBIAN_FRONTEND=noninteractive \
  && export TZ=Etc/UTC \
  && apt-get -y update \
  && apt-get install -y --no-install-recommends --no-install-suggests \
  ca-certificates \
  curl \
  unzip \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /download

ARG PLUGIN_INSTALL_DIR=/server/tf
RUN mkdir -p "${PLUGIN_INSTALL_DIR}"

# TF2 Competitive Fixes
ARG COMP_FIXES_FILE_NAME=tf2-comp-fixes.zip
ARG COMP_FIXES_VERSION=1.18.2
ARG COMP_FIXES_URL=https://github.com/ldesgoui/tf2-comp-fixes/releases/download/v${COMP_FIXES_VERSION}/${COMP_FIXES_FILE_NAME}
ARG COMP_FIXES_CHECKSUM=5ae2d191d62b567a1eb83d12de8e3d73903a518237dd782426c7a1b1d262227f
# TF2 11267535 inserted a virtual into the game rules classes, moving every later vtable
# slot up by one, so v1.18.2's RestartTournament hook lands on IsValveMap and its
# SetWinningTeam call on TimerMayExpire. The override below is v1.18.2's gamedata with
# those two offsets bumped (ldesgoui/tf2-comp-fixes#120), plus CTFFlameThrower::DeflectEntity
# 430 -> 431: at 430 the sm_fix_reflect_self_damage hook lands on DeflectPlayer and never
# fixes a reflected pipe or flare. Move both pins together.
ARG COMP_FIXES_GAMEDATA_URL=https://raw.githubusercontent.com/Arie/tf2-comp-fixes/d62652bfcd3f73e056618e1dfdfb44f36523929e/gamedata/tf2-comp-fixes.games.txt
ARG COMP_FIXES_GAMEDATA_CHECKSUM=9e00220f270c33ce7e0fde5c59790d8fb5bff06307fb94d019b8c67b0efed134
RUN curl -L "${COMP_FIXES_URL}" -o "${COMP_FIXES_FILE_NAME}" \
  && echo "${COMP_FIXES_CHECKSUM}  ${COMP_FIXES_FILE_NAME}" | sha256sum -c \
  && unzip -q -o "${COMP_FIXES_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/" \
  && curl -L "${COMP_FIXES_GAMEDATA_URL}" -o /tmp/tf2-comp-fixes.games.txt \
  && echo "${COMP_FIXES_GAMEDATA_CHECKSUM}  /tmp/tf2-comp-fixes.games.txt" | sha256sum -c \
  && mv /tmp/tf2-comp-fixes.games.txt "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt"

# F2's SourceMod plugins
ARG F2_SOURCEMOD_PLUGINS_FILE_NAME=f2-sourcemod-plugins.zip
ARG F2_SOURCEMOD_PLUGINS_VERSION=20250908-1757334414124
ARG F2_SOURCEMOD_PLUGINS_URL=https://github.com/F2/F2s-sourcemod-plugins/releases/download/${F2_SOURCEMOD_PLUGINS_VERSION}/${F2_SOURCEMOD_PLUGINS_FILE_NAME}
ARG F2_ENABLED_PLUGINS="afk.smx fixstvslot.smx logstf.smx medicstats.smx recordstv.smx restorescore.smx supstats2.smx waitforstv.smx"
RUN curl -L "${F2_SOURCEMOD_PLUGINS_URL}" -o "${F2_SOURCEMOD_PLUGINS_FILE_NAME}" \
  && unzip -q -j "${F2_SOURCEMOD_PLUGINS_FILE_NAME}" ${F2_ENABLED_PLUGINS} \
  -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/"

# SOAP-TF2DM - DM mode plugin (for warmup)
ARG SOAP_DM_FILE_NAME=soap.zip
ARG SOAP_DM_VERSION=4.4.8
ARG SOAP_DM_URL=https://github.com/sapphonie/SOAP-TF2DM/releases/download/v${SOAP_DM_VERSION}/${SOAP_DM_FILE_NAME}
RUN curl -L "${SOAP_DM_URL}" -o "${SOAP_DM_FILE_NAME}" \
  && unzip -q -o "${SOAP_DM_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/"

# Nothing later in this stage may unpack over the gamedata override; fail the build if one does.
RUN grep -q '"linux" "215"' "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt" \
  && grep -q '"linux" "167"' "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt" \
  && grep -q '"linux" "431"' "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt"

# Stage 3 : Final image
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
  && ln -s $HOME/.local/share/Steam/steamcmd/linux32 $HOME/.steam/sdk32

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

# Copy plugins and configs from build stage
COPY --from=plugins --chown=tf2 /server/tf/ "${SERVER_DIR}/tf/"

# MetaMod asks for PROT_EXEC when patching its own vtable, which SELinux denies
# on some container hosts (ADR 0004); the page only holds pointers, so RW is enough.
COPY --chmod=755 ./variants/base/patch_metamod.sh .
RUN ./patch_metamod.sh "${SERVER_DIR}"

# Disable useless (and potentially harmful) plugins
RUN mv "${SERVER_DIR}/tf/addons/sourcemod/plugins/"{nextmap,funcommands,funvotes}.smx "${SERVER_DIR}/tf/addons/sourcemod/plugins/disabled/" || true

# Move SOAP DM plugins to disabled/ so they only load via casual_warmup plugin
RUN mv "${SERVER_DIR}/tf/addons/sourcemod/plugins/soap_tf2dm.smx" "${SERVER_DIR}/tf/addons/sourcemod/plugins/disabled/" || true
RUN mv "${SERVER_DIR}/tf/addons/sourcemod/plugins/soap_tournament.smx" "${SERVER_DIR}/tf/addons/sourcemod/plugins/disabled/" || true

# Environment variables
ENV DEMOS_TF_APIKEY= \
  LOGS_TF_APIKEY= \
  ADMIN_LIST="" \
  DEFAULT_5CP_CFG="casual_5cp.cfg" \
  DEFAULT_KOTH_CFG="casual_koth.cfg" \
  DEFAULT_PL_CFG="casual_stopwatch.cfg" \
  DEFAULT_ULTIDUO_CFG="" \
  DEFAULT_PASSTIME_CFG="pt_global_pug.cfg" \
  DEFAULT_TFDB_CFG="dodgeball.cfg" \
  DEFAULT_MGE_CFG="mge.cfg" \
  DEFAULT_ARENA_CFG="tfarena_arena.cfg"

USER tf2

# Copy custom configs and plugins from base variant
COPY --chown=tf2 variants/base/tf/cfg/* "${SERVER_DIR}/tf/cfg/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/configs/* "${SERVER_DIR}/tf/addons/sourcemod/configs/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/configs/mge/* "${SERVER_DIR}/tf/addons/sourcemod/configs/mge/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/plugins/*.smx "${SERVER_DIR}/tf/addons/sourcemod/plugins/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/plugins/disabled/*.smx "${SERVER_DIR}/tf/addons/sourcemod/plugins/disabled/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/scripting/* "${SERVER_DIR}/tf/addons/sourcemod/scripting/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/translations/* "${SERVER_DIR}/tf/addons/sourcemod/translations/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/extensions/* "${SERVER_DIR}/tf/addons/sourcemod/extensions/"
# Copy maps
COPY --chown=tf2 maps/ "${SERVER_DIR}/tf/maps/"

# Copy custom entrypoint
COPY --chown=tf2 variants/base/enforced_cvars.cfg $SERVER_DIR/enforced_cvars.cfg
COPY --chown=tf2 variants/base/custom_entrypoint.sh .

# Root entrypoint for privileged operations (MTU configuration)
# Must be owned by root and run as root
USER root
COPY --chmod=755 variants/base/root_entrypoint.sh .

ENTRYPOINT [ "./root_entrypoint.sh" ]
CMD ["+sv_pure", "1", "+map", "pl_badwater", "+maxplayers", "24"]

EXPOSE $PORT/tcp
EXPOSE $PORT/udp
EXPOSE $STV_PORT/udp

HEALTHCHECK --interval=30s --timeout=30s --start-period=20s --retries=3 CMD [ "./healthcheck.sh" ]