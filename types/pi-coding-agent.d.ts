declare module "@earendil-works/pi-coding-agent" {
  export interface ExtensionAPI {
    on(event: string, handler: (event: any, ctx: any) => any | Promise<any>): void;
    sendMessage(message: { customType: string; content: string; display?: boolean; details?: unknown }, options?: { deliverAs?: "steer" | "followUp" | "nextTurn"; triggerTurn?: boolean }): void;
    registerCommand?(name: string, options: { description?: string; handler: (args: string, ctx: any) => any | Promise<any> }): void;
    getActiveTools?(): string[];
    getAllTools?(): Array<{ name?: string; description?: string; promptGuidelines?: string[]; sourceInfo?: unknown }>;
  }
}
