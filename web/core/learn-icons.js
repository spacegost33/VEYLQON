// Fixed, locally hosted artwork; no remote icons or user-controlled asset paths.
export const learnIcons=Object.freeze({hub:'hub',explorer:'explorer',courses:'courses',classroom:'classroom',exams:'exams',tutor:'tutor',practice:'practice',assign:'assign',roadmaps:'roadmaps',resources:'resources',analytics:'analytics'});
export function learnIconPath(section){return Object.hasOwn(learnIcons,section)?`/assets/learn/${learnIcons[section]}.svg`:null;}
