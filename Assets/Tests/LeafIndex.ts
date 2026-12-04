import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {ChiselC1PickStatueScenario} from "./ChiselC1PickStatueScenario"
import {ChiselC2ModesScenario} from "./ChiselC2ModesScenario"
import {ChiselC3CheckWrongScenario} from "./ChiselC3CheckWrongScenario"
import {ChiselC4SolveFromTableScenario} from "./ChiselC4SolveFromTableScenario"
import {ChiselC5SizesScenario} from "./ChiselC5SizesScenario"
import {ChiselC6StartLayoutScenario} from "./ChiselC6StartLayoutScenario"
import {ChiselShowBlockScenario} from "./ChiselShowBlockScenario"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {id: "c1_pick_statue_summons_block", typename: ChiselC1PickStatueScenario.getTypeName()},
    {id: "c2_modes_chisel_mark_restore_move", typename: ChiselC2ModesScenario.getTypeName()},
    {id: "c3_check_two_wrong", typename: ChiselC3CheckWrongScenario.getTypeName()},
    {
      id: "c4_solve_from_table_with_physics",
      typename: ChiselC4SolveFromTableScenario.getTypeName(),
      parameters: {stop_after_landing: {default: "no", type: "enum", options: ["no", "yes"]}},
    },
    {id: "c5_small_and_large_solve", typename: ChiselC5SizesScenario.getTypeName()},
    {id: "c6_statues_on_furniture_grey", typename: ChiselC6StartLayoutScenario.getTypeName()},
    {
      id: "util_show_block",
      typename: ChiselShowBlockScenario.getTypeName(),
      parameters: {
        puzzle: {default: "0", type: "enum", options: ["0", "1", "2", "3", "4", "5", "6"]},
        solve: {default: "no", type: "enum", options: ["no", "yes"]},
      },
    },
  ]
}
