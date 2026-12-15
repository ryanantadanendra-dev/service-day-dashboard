import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { CheckIns } from './check-ins';

describe('CheckIns', () => {
  let component: CheckIns;
  let fixture: ComponentFixture<CheckIns>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CheckIns],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(CheckIns);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
