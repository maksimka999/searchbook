import { ActionReducerMap, MetaReducer } from '@ngrx/store';
import {
  PolygonsState,
  polygonsFeature,
} from '../features/annotation/data-access/polygons.reducer';
import {
  QueriesState,
  queriesFeature,
} from '../features/search/data-access/queries.reducer';
import {
  SearchState,
  searchFeature,
} from '../features/search/data-access/search.reducer';
import { hydrationMetaReducer, persistenceMetaReducer } from './persistence';

export interface RootState {
  [searchFeature.name]: SearchState;
  [queriesFeature.name]: QueriesState;
  [polygonsFeature.name]: PolygonsState;
}

export const rootReducers: ActionReducerMap<RootState> = {
  [searchFeature.name]: searchFeature.reducer,
  [queriesFeature.name]: queriesFeature.reducer,
  [polygonsFeature.name]: polygonsFeature.reducer,
};

export const metaReducers: MetaReducer<RootState>[] = [
  hydrationMetaReducer,
  persistenceMetaReducer,
];
