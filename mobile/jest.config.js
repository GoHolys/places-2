module.exports = {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/src/test/setup.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1"
  },
  transformIgnorePatterns: [
    [
      "node_modules/(?!((jest-)?react-native|@react-native|expo(nent)?",
      "|@expo(nent)?/.*|expo-router|react-native-mmkv|@react-navigation/.*))"
    ].join("")
  ]
};
