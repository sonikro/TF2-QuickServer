ARG BASE_IMAGE=sonikro/fat-tf2-base:latest

# Stage 1: Download Plugins
FROM ubuntu:22.04 AS plugins

SHELL ["/bin/bash", "-c"]

RUN export DEBIAN_FRONTEND=noninteractive \
  && export TZ=Etc/UTC \
  && apt-get -y update \
  && apt-get install -y --no-install-recommends --no-install-suggests \
  ca-certificates \
  curl \
  unzip \
  p7zip-full \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /download

ARG PLUGIN_INSTALL_DIR=/server/tf
RUN mkdir -p "${PLUGIN_INSTALL_DIR}"

# SOAP-TF2DM - DM mode plugin
ARG SOAP_DM_FILE_NAME=soap.zip
ARG SOAP_DM_VERSION=4.4.8
ARG SOAP_DM_URL=https://github.com/sapphonie/SOAP-TF2DM/releases/download/v${SOAP_DM_VERSION}/${SOAP_DM_FILE_NAME}
RUN curl -L "${SOAP_DM_URL}" -o "${SOAP_DM_FILE_NAME}" \
  && unzip -q "${SOAP_DM_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/"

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

# MGEMod (by Maxijabase)
ARG MGEMOD_FILE_NAME=mge.zip
ARG MGEMOD_VERSION=v3.1.0-beta16
ARG MGEMOD_URL=https://github.com/maxijabase/MGEMod/releases/download/${MGEMOD_VERSION}/${MGEMOD_FILE_NAME}
RUN curl -L "${MGEMOD_URL}" -o "${MGEMOD_FILE_NAME}" \
  && unzip -q -n "${MGEMOD_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/"

# F2's SourceMod plugins
ARG F2_SOURCEMOD_PLUGINS_FILE_NAME=f2-sourcemod-plugins.zip
ARG F2_SOURCEMOD_PLUGINS_VERSION=20250908-1757334414124
ARG F2_SOURCEMOD_PLUGINS_URL=https://github.com/F2/F2s-sourcemod-plugins/releases/download/${F2_SOURCEMOD_PLUGINS_VERSION}/${F2_SOURCEMOD_PLUGINS_FILE_NAME}
ARG F2_ENABLED_PLUGINS="afk.smx fixstvslot.smx logstf.smx medicstats.smx recordstv.smx restorescore.smx supstats2.smx waitforstv.smx"
RUN curl -L "${F2_SOURCEMOD_PLUGINS_URL}" -o "${F2_SOURCEMOD_PLUGINS_FILE_NAME}" \
  && unzip -q -j "${F2_SOURCEMOD_PLUGINS_FILE_NAME}" ${F2_ENABLED_PLUGINS} \
  -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/"

# ETF2L configs
ARG ETF2L_CONFIGS_FILE_NAME=etf2l_configs.zip
ARG ETF2L_CONFIGS_VERSION=1.0.24
ARG ETF2L_CONFIGS_URL=https://github.com/ETF2L/gameserver-configs/releases/download/${ETF2L_CONFIGS_VERSION}/${ETF2L_CONFIGS_FILE_NAME}
RUN curl -L "${ETF2L_CONFIGS_URL}" -o "${ETF2L_CONFIGS_FILE_NAME}" \
  && unzip -q "${ETF2L_CONFIGS_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/cfg/"

# RGL configs and plugins
ARG RGL_CONFIGS_FILE_NAME=server-resources-updater.zip
ARG RGL_CONFIGS_VERSION=v369
ARG RGL_CONFIGS_URL=https://github.com/RGLgg/server-resources-updater/releases/download/${RGL_CONFIGS_VERSION}/${RGL_CONFIGS_FILE_NAME}
RUN curl -L "${RGL_CONFIGS_URL}" -o "${RGL_CONFIGS_FILE_NAME}" \
  && unzip -q "${RGL_CONFIGS_FILE_NAME}" \
  && cp "cfg/"* "${PLUGIN_INSTALL_DIR}/cfg/" \
  && cp "addons/sourcemod/plugins/"{config_checker,rglqol}.smx "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/" \
  && cp "addons/sourcemod/scripting/"{config_checker,rglqol}.sp "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/" \
  && mkdir -p "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/disabled" \
  && cp "addons/sourcemod/plugins/disabled/"{p4sstime,roundtimer_override}.smx "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/disabled/" \
  && mkdir -p "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/disabled" \
  && cp "addons/sourcemod/scripting/disabled/roundtimer_override.sp" "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/disabled/"

# MapDownloader plugin
RUN curl -L "https://github.com/spiretf/mapdownloader/raw/refs/heads/master/plugin/mapdownloader.smx" \
  -o "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/mapdownloader.smx"

# demos.tf plugin
RUN curl -L "https://github.com/demostf/plugin/raw/master/demostf.smx" \
  -o "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/demostf.smx"

# TF2Rue - Rounds Until End plugin
ARG TF2RUE_FILE_NAME=tf2rue.zip
ARG TF2RUE_VERSION=v0.0.13
ARG TF2RUE_URL=https://github.com/sapphonie/tf2rue/releases/download/${TF2RUE_VERSION}/${TF2RUE_FILE_NAME}
RUN curl -L "${TF2RUE_URL}" -o "${TF2RUE_FILE_NAME}" \
  && unzip -q -n "${TF2RUE_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/"

# STeph's AntiCheat (StAC) - Anti-cheat plugin
ARG STAC_PLUGIN_VERSION=v6.3.9
ARG STAC_PLUGIN_FILE_NAME=stac.zip
ARG STAC_PLUGIN_URL=https://github.com/sapphonie/StAC-tf2/releases/download/${STAC_PLUGIN_VERSION}/${STAC_PLUGIN_FILE_NAME}
RUN curl -L "${STAC_PLUGIN_URL}" -o "${STAC_PLUGIN_FILE_NAME}" \
  && unzip -q -o "${STAC_PLUGIN_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/" \
  && rm "${STAC_PLUGIN_FILE_NAME}"

# SourceTV Manager - StAC bundles v1.2, whose CHLTVServer::BroadcastLocalChat detour segfaults the
# server on TF2 11267535+ as soon as a SourceTV spectator sends a chat message. v1.3-beta2 fixes it
# (peace-maker/sourcetvmanager@b31e0b0); it must be unpacked after StAC to replace the bundled copy.
ARG SOURCETVMANAGER_VERSION=v1.3-beta2
ARG SOURCETVMANAGER_FILE_NAME=sourcetvmanager-sm1.12-linux-${SOURCETVMANAGER_VERSION}.tar.gz
ARG SOURCETVMANAGER_URL=https://github.com/peace-maker/sourcetvmanager/releases/download/${SOURCETVMANAGER_VERSION}/${SOURCETVMANAGER_FILE_NAME}
ARG SOURCETVMANAGER_CHECKSUM=17c4e83c2d5d8866c323814b7d8d48f94a697b806feff32ad5741cb24270dd8c
RUN curl -L "${SOURCETVMANAGER_URL}" -o "${SOURCETVMANAGER_FILE_NAME}" \
  && echo "${SOURCETVMANAGER_CHECKSUM}  ${SOURCETVMANAGER_FILE_NAME}" | sha256sum -c \
  && tar -xzf "${SOURCETVMANAGER_FILE_NAME}" -C "${PLUGIN_INSTALL_DIR}/" \
    addons/sourcemod/extensions/sourcetvmanager.ext.2.tf2.so \
    addons/sourcemod/gamedata/sourcetvmanager.games.txt \
  && rm "${SOURCETVMANAGER_FILE_NAME}"

# Enhanced Match Timer (ozfortress)
ARG EMT_VERSION=v1.5.2
ARG EMT_FILE_NAME=enhanced_match_timer.zip
ARG EMT_URL=https://github.com/ozfortress/Enhanced-Match-Timer/releases/download/${EMT_VERSION}/${EMT_FILE_NAME}
RUN curl -L "${EMT_URL}" -o "${EMT_FILE_NAME}" \
  && unzip -q -j "${EMT_FILE_NAME}" "plugins/enhanced_match_timer.smx" -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/" \
  && rm "${EMT_FILE_NAME}"

# Updated Pause Plugin
ARG UPDATED_PAUSE_FILE_NAME=updated-pause-plugin.zip
ARG UPDATED_PAUSE_VERSION=v1.4.2
ARG UPDATED_PAUSE_URL=https://github.com/l-Aad-l/updated-pause-plugin/releases/download/${UPDATED_PAUSE_VERSION}/${UPDATED_PAUSE_FILE_NAME}
RUN curl -L "${UPDATED_PAUSE_URL}" -o "${UPDATED_PAUSE_FILE_NAME}" \
  && unzip -q -o "${UPDATED_PAUSE_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/"

# Dodgeball plugin 

ARG DODGEBALL_PLUGIN_VERSION_NUMBER=2.2.0-beta
ARG DODGEBALL_PLUGIN_FILE_NAME=TF2-Dodgeball-2.2.0.zip
ARG DODGEBALL_PLUGIN_URL=https://github.com/Silorak/TF2-Dodgeball/releases/download/v${DODGEBALL_PLUGIN_VERSION_NUMBER}/${DODGEBALL_PLUGIN_FILE_NAME}
RUN curl -L "${DODGEBALL_PLUGIN_URL}" -o "${DODGEBALL_PLUGIN_FILE_NAME}" \
  && unzip -q "${DODGEBALL_PLUGIN_FILE_NAME}" -d tfdb \
  && cp -r "tfdb/TF2-Dodgeball-2.2.0/TF2Dodgeball/"* "${PLUGIN_INSTALL_DIR}/" \
  && rm -f \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/tfdb_airblast_prevention.smx" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/tfdb_anti_switch.smx" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/tfdb_no_block.smx" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/NERandSOLO.smx" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/tfdb_airblast_prevention.sp" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/tfdb_anti_switch.sp" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/tfdb_no_block.sp" \
  "${PLUGIN_INSTALL_DIR}/addons/sourcemod/scripting/NERandSOLO.sp" \
  && mkdir -p "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/disabled" \
  && mv "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/dodgeball.smx" "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/disabled/dodgeball.smx" \
  && mv "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/tfdb_pvb.smx" "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/disabled/tfdb_pvb.smx" \
  && rm -rf "${DODGEBALL_PLUGIN_FILE_NAME}" tfdb

# 4v4 PASS Time (p4sstime) - plugin and gamedata only, from the official release.
# Maps are deliberately out: the image already bakes the passtime map set. The cfgs
# (pt_global_pug/official/cup + pt_pug_whitelist) live in variants/base/tf/cfg and are
# refreshed from the same tag, and the entrypoint only execs DEFAULT_PASSTIME_CFG on
# pass_ maps. The plugin gates itself on the map gamemode (p4sstime.sp, OnMapStart:
# SetFailState when tf_gamemode_passtime is 0), so it runs on pass_ maps only and
# unloads itself on every other map.
ARG P4SSTIME_VERSION=v3.2.3
ARG P4SSTIME_FILE_NAME=p4sstime.zip
ARG P4SSTIME_URL=https://github.com/p4sstime/p4sstime-server-resources/releases/download/${P4SSTIME_VERSION}/${P4SSTIME_FILE_NAME}
ARG P4SSTIME_CHECKSUM=ecf9971eb482ae0c928f56a7ae7d77deca680dc1a7bb1e5c7a21805c58b786ea
RUN curl -L "${P4SSTIME_URL}" -o "${P4SSTIME_FILE_NAME}" \
  && echo "${P4SSTIME_CHECKSUM}  ${P4SSTIME_FILE_NAME}" | sha256sum -c - \
  && unzip -q -o "${P4SSTIME_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/" \
  && rm "${P4SSTIME_FILE_NAME}" \
  && test -s "${PLUGIN_INSTALL_DIR}/addons/sourcemod/plugins/p4sstime.smx" \
  && test -s "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/p4sstime.txt"


# FBTF configs (latest version)
ARG FBTF_CONFIGS_FILE_NAME=FBTF-Config-Files.zip
ARG FBTF_CONFIGS_URL=https://github.com/joaokoehlerz/FBTF-Config-Files/releases/latest/download/${FBTF_CONFIGS_FILE_NAME}

RUN curl -L "${FBTF_CONFIGS_URL}" -o "${FBTF_CONFIGS_FILE_NAME}" \
  && unzip -q "${FBTF_CONFIGS_FILE_NAME}" \
  && mv "fbtf_cfg/"* "${PLUGIN_INSTALL_DIR}/cfg/"

# ozfortress configs
ARG OZFORTRESS_CONFIGS_VERSION=master
ARG OZFORTRESS_CONFIGS_FILE_NAME=server-configs-${OZFORTRESS_CONFIGS_VERSION}.zip
ARG OZFORTRESS_CONFIGS_URL=https://github.com/ozfortress/server-configs/archive/${OZFORTRESS_CONFIGS_VERSION}.zip
RUN curl -L "${OZFORTRESS_CONFIGS_URL}" -o "${OZFORTRESS_CONFIGS_FILE_NAME}" \
  && unzip -q "${OZFORTRESS_CONFIGS_FILE_NAME}" \
  && cp "server-configs-${OZFORTRESS_CONFIGS_VERSION}/cfg/"* "${PLUGIN_INSTALL_DIR}/cfg/"

# ozfortress bans enforcement plugin
ARG OZF_BANS_FILE_NAME=ozf_bans.zip
ARG OZF_BANS_VERSION=2.0.3
ARG OZF_BANS_URL=https://github.com/ozfortress/ozf-bans-enforcement/releases/download/v${OZF_BANS_VERSION}/${OZF_BANS_FILE_NAME}
ARG OZF_BANS_CHECKSUM=9d3f9fda74c746d0f26863cc81096ca8f4c1cd7df18398f70d70e64b7c7146f8
RUN curl -L "${OZF_BANS_URL}" -o "${OZF_BANS_FILE_NAME}" \
  && echo "${OZF_BANS_CHECKSUM}  ${OZF_BANS_FILE_NAME}" | sha256sum -c \
  && unzip -q "${OZF_BANS_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/" \
  && rm "${OZF_BANS_FILE_NAME}"

# SteamPawn - NativePawn compiler for Pawn scripting
ARG STEAMPAWN_FILE_NAME=package.zip
ARG STEAMPAWN_VERSION=1.2.0.2
ARG STEAMPAWN_URL=https://github.com/nosoop/SM-SteamPawn/releases/download/${STEAMPAWN_VERSION}/${STEAMPAWN_FILE_NAME}
RUN curl -L "${STEAMPAWN_URL}" -o "${STEAMPAWN_FILE_NAME}" \
  && unzip -q "${STEAMPAWN_FILE_NAME}" -d "${PLUGIN_INSTALL_DIR}/addons/sourcemod/" \
  && rm "${STEAMPAWN_FILE_NAME}"

# Nothing later in this stage may unpack over the gamedata override; fail the build if one does.
RUN grep -q '"linux" "215"' "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt" \
  && grep -q '"linux" "167"' "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt" \
  && grep -q '"linux" "431"' "${PLUGIN_INSTALL_DIR}/addons/sourcemod/gamedata/tf2-comp-fixes.games.txt" \
  && echo "cb86cb18d1250d08d6f352bd06c3639c473cfdad9884733fa7a69c2b7019ee3e  ${PLUGIN_INSTALL_DIR}/addons/sourcemod/extensions/sourcetvmanager.ext.2.tf2.so" | sha256sum -c

# Stage 2 : Final image
FROM ${BASE_IMAGE}

# Copy plugins and configs from build stage
COPY --from=plugins --chown=tf2 /server/tf/ "${SERVER_DIR}/tf/"

# MetaMod asks for PROT_EXEC when patching its own vtable, which SELinux denies
# on some container hosts (ADR 0004); the page only holds pointers, so RW is enough.
COPY --chmod=755 ./variants/base/patch_metamod.sh .
RUN ./patch_metamod.sh "${SERVER_DIR}"

# Disable useless (and potentially harmful) plugins
RUN mv "${SERVER_DIR}/tf/addons/sourcemod/plugins/"{nextmap,funcommands,funvotes}.smx "${SERVER_DIR}/tf/addons/sourcemod/plugins/disabled/" || true

# Environment variables
ENV DEMOS_TF_APIKEY= \
  LOGS_TF_APIKEY= \
  ADMIN_LIST="" \
  DEFAULT_5CP_CFG="" \
  DEFAULT_KOTH_CFG="" \
  DEFAULT_PL_CFG="" \
  DEFAULT_ULTIDUO_CFG="" \
  DEFAULT_PASSTIME_CFG="pt_global_pug.cfg" \
  DEFAULT_TFDB_CFG="dodgeball.cfg" \
  DEFAULT_MGE_CFG="mge.cfg" \
  DEFAULT_ARENA_CFG="tfarena_arena.cfg"

USER tf2

# Copy custom configs and plugins from base variant
COPY --chown=tf2 variants/base/tf/cfg/* "${SERVER_DIR}/tf/cfg/"
COPY --chown=tf2 variants/base/tf/cfg/sourcemod/stac.cfg "${SERVER_DIR}/tf/cfg/sourcemod/stac.cfg"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/configs/* "${SERVER_DIR}/tf/addons/sourcemod/configs/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/configs/mge/* "${SERVER_DIR}/tf/addons/sourcemod/configs/mge/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/plugins/*.smx "${SERVER_DIR}/tf/addons/sourcemod/plugins/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/plugins/disabled/*.smx "${SERVER_DIR}/tf/addons/sourcemod/plugins/disabled/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/scripting/* "${SERVER_DIR}/tf/addons/sourcemod/scripting/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/translations/* "${SERVER_DIR}/tf/addons/sourcemod/translations/"
COPY --chown=tf2 variants/base/tf/addons/sourcemod/extensions/* "${SERVER_DIR}/tf/addons/sourcemod/extensions/"
# Copy maps
COPY --chown=tf2 maps/ "${SERVER_DIR}/tf/maps/"

# Copy vscripts
COPY --chown=tf2 variants/base/tf/scripts/vscripts/ "${SERVER_DIR}/tf/scripts/vscripts/"

# Copy custom entrypoint
COPY --chown=tf2 variants/base/enforced_cvars.cfg $SERVER_DIR/enforced_cvars.cfg
COPY --chown=tf2 variants/base/custom_entrypoint.sh .

# Root entrypoint for privileged operations (MTU configuration)
# Must be owned by root and run as root
USER root
COPY --chmod=755 variants/base/root_entrypoint.sh .

# Prune fat that is not needed at runtime (TF2 install and autoupdate run as tf2)
RUN rm -rf /root/.local/share/Steam /root/.steam

ENTRYPOINT [ "./root_entrypoint.sh" ]
CMD ["+sv_pure", "1", "+map", "cp_badlands", "+maxplayers", "24"]

EXPOSE $PORT/tcp
EXPOSE $PORT/udp
EXPOSE $STV_PORT/udp

HEALTHCHECK --interval=30s --timeout=30s --start-period=20s --retries=3 CMD [ "./healthcheck.sh" ]
