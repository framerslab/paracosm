/**
 * The HEXACO trait model of a person who talks with an agent. The axes are
 * those of `hexacoModel`, in its order; the cues are other ones. That
 * model's cues say how a leader decides in a crisis. These say how a person
 * comes across in a conversation, each written from public-domain
 * IPIP-HEXACO items of its own domain and turned to the second person.
 *
 * A low cue is written from minus-keyed items and a high cue from
 * plus-keyed ones, so each says what the items at its end of the scale say.
 * `cueSources` lists them by item id. The model has no drift: a person's
 * traits stay as they are for a whole conversation.
 *
 * Items and keying: https://ipip.ori.org/newHEXACO_PI_key.htm
 *
 * @module paracosm/engine/traits/hexaco-chat-user
 */

import { hexacoModel } from './hexaco.js';
import type { TraitModel } from './index.js';

/** `hexacoModel`'s six axes with cues for a person in a conversation. */
export const hexacoChatUserModel: TraitModel & Required<Pick<TraitModel, 'cueSources'>> = {
  id: 'hexaco-chat-user',
  name: 'HEXACO, a person in conversation',
  description:
    'The six HEXACO axes with cues for a person who talks with an agent, worded from public-domain ' +
    'IPIP-HEXACO items. Used by conversation twins. No drift.',
  citation: 'Ashton, Lee & Goldberg, PAID 42(8), 2007; items at https://ipip.ori.org/newHEXACO_PI_key.htm',
  // The poles of hexacoModel's axes are written for a leader, so they stay behind.
  axes: hexacoModel.axes.map(({ id, label, description }) => ({ id, label, description })),
  defaults: { ...hexacoModel.defaults },
  drift: { outcomes: {}, leaderPull: {}, roleActivation: {} },
  cues: {
    emotionality: {
      low: 'you rarely worry, stay calm under pressure and seldom get emotional',
      high: 'you worry about things, get stressed out easily and look for reassurance and support',
    },
    openness: {
      low: "you like to be thought of as a normal kind of person, avoid difficult reading and don't go deeply into a subject",
      high: 'you are full of ideas, have a vivid imagination and enjoy intellectual games',
    },
    honestyHumility: {
      low: 'you flatter people to get ahead, tell them what they want to hear so that they do what you want, and boast about yourself',
      high: "you don't pretend to be more than you are and don't think you are better than other people",
    },
    conscientiousness: {
      low: "you jump into things without thinking, pay too little attention to details and don't finish what you start",
      high: 'you make plans and stick to them, pay attention to details and like order',
    },
    extraversion: {
      low: 'you say little, keep in the background and are hard to get to know',
      high: 'you talk a lot, love to chat and are never at a loss for words',
    },
    agreeableness: {
      low: "you are easily annoyed by others' mistakes, quick to judge and hard to satisfy",
      high: 'you rarely get irritated, take things as they come and are inclined to forgive others',
    },
  },
  cueSources: {
    emotionality: {
      low: ['E-Anxi-06', 'E-Anxi-09', 'E-Sent-10'],
      high: ['E-Anxi-02', 'E-Anxi-03', 'E-Depe-01', 'E-Depe-08'],
    },
    openness: {
      low: ['O-Unco-09', 'O-Inqu-08', 'O-Inqu-10'],
      high: ['O-Crea-04', 'O-Crea-01', 'O-Inqu-03'],
    },
    honestyHumility: {
      low: ['H-Sinc-02', 'H-Sinc-03', 'H-Mode-10'],
      high: ['H-Sinc-01', 'H-Mode-01'],
    },
    conscientiousness: {
      low: ['C-Prud-04', 'C-Perf-09', 'C-Orga-08'],
      high: ['C-Prud-02', 'C-Perf-01', 'C-Orga-03'],
    },
    extraversion: {
      low: ['X-Expr-08', 'X-SocB-07', 'X-Soci-09'],
      high: ['X-Expr-01', 'X-Soci-03', 'X-Expr-02'],
    },
    agreeableness: {
      low: ['A-Pati-06', 'A-Flex-07', 'A-Gent-06', 'A-Flex-09'],
      high: ['A-Pati-04', 'A-Gent-02', 'A-Forg-03'],
    },
  },
};
