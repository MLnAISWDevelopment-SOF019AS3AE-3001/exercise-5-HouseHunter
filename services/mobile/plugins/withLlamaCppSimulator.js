const { createRunOncePlugin, withXcodeProject } = require('@expo/config-plugins');

const BUILD_PHASE_NAME = '[HouseHunter] Embed llama.cpp for Simulator';

const withLlamaCppSimulator = (config) =>
  withXcodeProject(config, (config) => {
    const project = config.modResults;
    const targetName = config.modRequest.projectName;
    const targetId = project.findTargetKey(targetName ?? '');

    if (!targetId) {
      throw new Error(`Could not find iOS app target "${targetName}" for llama.cpp embedding`);
    }

    const buildPhases = project.pbxNativeTargetSection()[targetId]?.buildPhases ?? [];
    if (buildPhases.some((phase) => phase.comment === BUILD_PHASE_NAME)) {
      return config;
    }

    project.addBuildPhase([], 'PBXShellScriptBuildPhase', BUILD_PHASE_NAME, targetId, {
      shellPath: '/bin/sh',
      shellScript: `if [ "$PLATFORM_NAME" = "iphonesimulator" ]; then
  SOURCE_FRAMEWORK="$BUILT_PRODUCTS_DIR/llama.framework"
  DESTINATION_FRAMEWORK="$TARGET_BUILD_DIR/$FRAMEWORKS_FOLDER_PATH/llama.framework"

  if [ ! -f "$SOURCE_FRAMEWORK/llama" ]; then
    echo "error: llama.framework was not built by the local SPM dependency" >&2
    exit 1
  fi

  mkdir -p "$(dirname "$DESTINATION_FRAMEWORK")"
  ditto "$SOURCE_FRAMEWORK" "$DESTINATION_FRAMEWORK"

  if [ "$CODE_SIGNING_ALLOWED" = "YES" ]; then
    SIGN_IDENTITY="$EXPANDED_CODE_SIGN_IDENTITY"
    if [ -z "$SIGN_IDENTITY" ]; then
      SIGN_IDENTITY=-
    fi
    /usr/bin/codesign --force --sign "$SIGN_IDENTITY" --timestamp=none "$DESTINATION_FRAMEWORK"
  fi
fi
`,
    alwaysOutOfDate: true,
    });

    return config;
  });

module.exports = createRunOncePlugin(
  withLlamaCppSimulator,
  'withLlamaCppSimulator',
  '1.0.0'
);
