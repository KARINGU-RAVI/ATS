/**
 * Type definitions for recorder steps and related data structures
 */

export interface SeLocator {
  type: string;
  value: string;
  precedence: number;
}

export interface ElementField {
  id: string;
  tagName: string;
  nodeName: string;
  nodeValue: string;
  className: string;
  textContent: string;
  data: string;
  type: string;
  role: string;
  name: string;
  value: string;
  placeholder: string;
  shadowRoot: boolean;
  labelForElement: string;
  innerHTML: string;
  outerHTML: string;
  parent1OuterHTML: string;
  parent2OuterHTML: string;
  parent3OuterHTML: string;
  absoluteXPath: string;
  nodeType: number;
  href: string;
  seLocators: SeLocator[];
  parentElement: null;
  meaningfulName: string;
  uuid: string;
}

export interface ScreenInfo {
  url: string;
  title: string;
  document: string;
}

export interface BaseStep {
  sessionId: string;
  sessionName: string;
  aUTName: string;
  published: boolean;
  isVerifiedText: boolean;
  isVerifiedValue: boolean;
  isVerifiedElement: boolean;
  isExtractText: boolean;
  isVerifiedImage: boolean;
  oid: number;
  sequenceNumber: number;
  screen: ScreenInfo;
  additionalInfo: any;
  timestamp?: number;
}

export interface NavigateStep extends BaseStep {
  type: 'navigate';
  action: 'navigate';
  url: string;
  actionDescription: string;
}

export interface ClickStep extends BaseStep {
  type: 'click';
  action: 'click';
  actionType: 0;
  field: ElementField;
  actionDescription: string;
}

export interface InputStep extends BaseStep {
  type: 'input';
  action: 'input';
  actionType: 1;
  field: ElementField;
  actionDescription: string;
}

/**
 * Union type for all step types
 */
export type RecorderStep = NavigateStep | ClickStep | InputStep;

/**
 * Session data for authentication
 */
export interface SessionData {
  userId: string;
  email: string;
  token: string;
  timestamp: string;
}

/**
 * Engine status information
 */
export interface EngineStatus {
  running: boolean;
  sap: boolean;
  java: boolean;
}

/**
 * Recording state
 */
export interface RecordingState {
  recording: boolean;
  paused: boolean;
  playing: boolean;
  steps: RecorderStep[];
  isNavigating: boolean;
}
