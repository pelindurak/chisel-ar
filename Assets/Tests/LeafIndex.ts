import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {ChiselC1PickStatueScenario} from "./ChiselC1PickStatueScenario"
import {ChiselC2ModesScenario} from "./ChiselC2ModesScenario"
import {ChiselC3CheckWrongScenario} from "./ChiselC3CheckWrongScenario"
import {ChiselC4SolveFromTableScenario} from "./ChiselC4SolveFromTableScenario"
import {ChiselC5SizesScenario} from "./ChiselC5SizesScenario"
import {ChiselC6StartLayoutScenario} from "./ChiselC6StartLayoutScenario"
import {ChiselFlickScenario} from "./ChiselFlickScenario"
import {ChiselInspectScenario} from "./ChiselInspectScenario"
import {ChiselRotateDemoScenario} from "./ChiselRotateDemoScenario"
import {ChiselShowBlockScenario} from "./ChiselShowBlockScenario"
import {ChiselSolveDemoScenario} from "./ChiselSolveDemoScenario"
import {ChiselSolvedTitleScenario} from "./ChiselSolvedTitleScenario"
import {ChiselTutorialScenario} from "./ChiselTutorialScenario"
import {ChiselTutorialExitScenario} from "./ChiselTutorialExitScenario"
import {ChiselViewSolvedScenario} from "./ChiselViewSolvedScenario"
import {ChiselVideoPayoffScenario} from "./ChiselVideoPayoffScenario"
import {ChiselVideoPickScenario} from "./ChiselVideoPickScenario"
import {ChiselVideoRoomScenario} from "./ChiselVideoRoomScenario"
import {ChiselVideoRulesScenario} from "./ChiselVideoRulesScenario"
import {ChiselVideoToolsScenario} from "./ChiselVideoToolsScenario"
import {ChiselVideoTutorialScenario} from "./ChiselVideoTutorialScenario"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {id: "c1_pick_statue_summons_block", typename: ChiselC1PickStatueScenario.getTypeName()},
    {id: "c2_modes_chisel_mark_restore_move", typename: ChiselC2ModesScenario.getTypeName()},
    {id: "c3_check_two_wrong", typename: ChiselC3CheckWrongScenario.getTypeName()},
    {
      id: "c4_solve_after_moving_block",
      typename: ChiselC4SolveFromTableScenario.getTypeName(),
    },
    {id: "c5_small_and_large_solve", typename: ChiselC5SizesScenario.getTypeName()},
    {id: "c6_statues_on_furniture_grey", typename: ChiselC6StartLayoutScenario.getTypeName()},
    {id: "f1_flick_closes_puzzle", typename: ChiselFlickScenario.getTypeName()},
    {id: "i1_inspect_solved_statue", typename: ChiselInspectScenario.getTypeName()},
    {id: "t1_tutorial_all_steps", typename: ChiselTutorialScenario.getTypeName()},
    {id: "t2_tutorial_skip_exit_reset", typename: ChiselTutorialExitScenario.getTypeName()},
    {
      id: "s1_solved_title",
      typename: ChiselSolvedTitleScenario.getTypeName(),
      parameters: {
        puzzle: {default: "0", type: "enum", options: ["0", "1", "2", "3", "4", "5", "6"]},
      },
    },
    {
      id: "d1_rotate_by_hand_demo",
      typename: ChiselRotateDemoScenario.getTypeName(),
      parameters: {
        puzzle: {default: "0", type: "enum", options: ["0", "1", "2", "3", "4", "5", "6"]},
        pace: {default: "normal", type: "enum", options: ["normal", "slow"]},
      },
    },
    {
      id: "d2_solve_step_by_step_demo",
      typename: ChiselSolveDemoScenario.getTypeName(),
      parameters: {
        puzzle: {
          default: "apple",
          type: "enum",
          options: ["house", "apple", "mushroom", "duck", "cactus", "cat", "elephant"],
        },
        pace: {default: "normal", type: "enum", options: ["fast", "normal", "slow"]},
      },
    },
    {
      id: "v1_view_solved",
      typename: ChiselViewSolvedScenario.getTypeName(),
      parameters: {
        puzzle: {
          default: "all",
          type: "enum",
          options: ["all", "house", "apple", "mushroom", "duck", "cactus", "cat", "elephant"],
        },
        viewSec: {default: "4", type: "enum", options: ["2", "4", "8"]},
      },
    },
    {
      id: "video_1_room",
      typename: ChiselVideoRoomScenario.getTypeName(),
      parameters: {
        solved: {default: "no", type: "enum", options: ["no", "yes"]},
        fallback: {default: "no", type: "enum", options: ["no", "yes"]},
      },
    },
    {
      id: "video_2_pick_statue",
      typename: ChiselVideoPickScenario.getTypeName(),
      parameters: {puzzle: {default: "house", type: "enum", options: ["house", "apple", "mushroom", "duck", "cactus", "cat", "elephant"]}},
    },
    {id: "video_3_tutorial_intro", typename: ChiselVideoTutorialScenario.getTypeName()},
    {
      id: "video_4_rules",
      typename: ChiselVideoRulesScenario.getTypeName(),
      parameters: {
        puzzle: {default: "auto", type: "enum", options: ["auto", "apple", "mushroom", "duck", "cactus", "cat", "elephant"]},
        highlight: {default: "yes", type: "enum", options: ["yes", "no"]},
        pace: {default: "normal", type: "enum", options: ["fast", "normal", "slow"]},
      },
    },
    {
      id: "video_5_tools",
      typename: ChiselVideoToolsScenario.getTypeName(),
      parameters: {pace: {default: "normal", type: "enum", options: ["fast", "normal", "slow"]}},
    },
    {
      id: "video_6_payoff",
      typename: ChiselVideoPayoffScenario.getTypeName(),
      parameters: {puzzle: {default: "house", type: "enum", options: ["house", "apple", "mushroom", "duck", "cactus", "cat", "elephant"]}},
    },
    {
      id: "util_show_block",
      typename: ChiselShowBlockScenario.getTypeName(),
      parameters: {
        puzzle: {default: "0", type: "enum", options: ["0", "1", "2", "3", "4", "5", "6"]},
        solve: {default: "no", type: "enum", options: ["no", "yes"]},
        states: {default: "no", type: "enum", options: ["no", "yes"]},
        check: {default: "no", type: "enum", options: ["no", "yes"]},
        tutorialStep: {default: "0", type: "enum", options: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]},
      },
    },
  ]
}
