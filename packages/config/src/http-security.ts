export function exposeApiDocs(nodeEnv: string | undefined): boolean {
  return nodeEnv !== 'production';
}

export function apiContentSecurityPolicy(): {
  useDefaults: false;
  directives: {
    defaultSrc: ["'none'"];
    baseUri: ["'none'"];
    frameAncestors: ["'none'"];
    formAction: ["'none'"];
  };
} {
  return {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'none'"],
    },
  };
}
