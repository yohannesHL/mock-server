# Generate a Mockoon environment

Give an AI agent this short prompt and replace the bracketed text with the API name and whether it is public or private:

> Create a complete Mockoon API environment definition for [public or private API name], using https://github.com/yohannesHL/mock-server for context. Return only the full importable JSON document.

Save the result as a `.json` file in the consuming project. Reference it from `mock-server.config.json` with `file`, or load it in the SDK with `createEnvironment({ name, data })`.

Mock Server validates the document with Mockoon when it is created. For SDK setup, see the [SDK guide](sdk.md); for project-local files, see [CLI and connected projects](cli.md).
