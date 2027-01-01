import type { components } from './generated/openapi'

type Schemas = components['schemas']
export type Features = Schemas['Features']
export type User = Schemas['UserOut']
export type DeviceCode = Schemas['DeviceCodeOut']
export type Asked = Schemas['AskedOut']
export type Game = Schemas['GameOut']
export type Seat = Schemas['SeatOut']
export type Scenario = Schemas['ScenarioOut']
export type Situation = Schemas['SituationOut']
export type ColorKey = NonNullable<Seat['color_key']>
export type Comment = Schemas['CommentOut']
/** One step of the tutorial. */
export type Lesson = Omit<Schemas['LessonOut'], 'command'> & { command: Command | null }
export type LivePlayer = Schemas['LivePlayer']
export type LobbyTalk = Schemas['LobbyTalk']
export type LobbyInvite = Schemas['LobbyInvite']
export type Social = Schemas['SocialOut']
export type Person = Schemas['PersonOut']
export type Invite = Schemas['InviteOut']
export type Played = Schemas['PlayedOut']

export type View = Schemas['View']
export type MapShape = Schemas['MapShape']
export type SeenEvent = Schemas['SeenEvent']
export type Offer = Schemas['OfferView']
export type PlayerPublic = Schemas['PlayerPublic']
export type OpenDecision = Schemas['OpenDecision']
export type PlayableCard = Schemas['PlayableCard']
export type Cards = Schemas['View']['me']['hand']
export type Emoji = Schemas['ReactMessage']['emoji'] & string
export type Target = Schemas['ReactMessage']['target']
export type Ready = Schemas['TalkMessage']['ready'] & string
/** What somebody says: their own words, or the name of a ready sentence. */
export type Words = { text: string } | { ready: Ready }
export type Command = { kind: string } & Record<string, unknown>

export type ServerMessage =
  | Schemas['LobbyMessage']
  | Schemas['WelcomeMessage']
  | Schemas['UpdateMessage']
  | Schemas['CommandResultMessage']
  | Schemas['PresenceMessage']
  | Schemas['TimerMessage']
  | Schemas['TalkMessage']
  | Schemas['ReactionMessage']
  | Schemas['ClosedMessage']
  | Schemas['PingMessage']
