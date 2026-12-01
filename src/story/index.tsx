import {ImageToDistrict,CitiesSideBySide,Validation} from './VegetationSteps';
import {SolarResults,SolarPlaces,SolarErrors,SolarLabels,SolarVlm,BeforeAfter} from './SolarSteps';
import {EfficiencyStep,WorkflowStep} from './AgentSteps';
import {ClosingStep} from './ClosingStep';

// The research-story steps, in one lazily loaded chunk so the homepage's first steps do not wait for them.
const STEPS={'image-to-district':ImageToDistrict,cities:CitiesSideBySide,validation:Validation,solar:SolarResults,places:SolarPlaces,errors:SolarErrors,
 labels:SolarLabels,vlm:SolarVlm,'before-after':BeforeAfter,efficiency:EfficiencyStep,agents:WorkflowStep,closing:ClosingStep};
export type StoryStepName=keyof typeof STEPS;
export default function StoryStep({name}:{name:StoryStepName}){const Step=STEPS[name];return <Step/>}
